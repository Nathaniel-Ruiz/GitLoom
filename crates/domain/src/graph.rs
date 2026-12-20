use serde::{Deserialize, Serialize};

use crate::model::CommitSummary;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum GraphEdgeKind {
    /// Straight vertical line passing through the row without touching the commit node.
    PassThrough,
    /// Connects the commit node downward to a parent lane.
    ToParent,
    /// Connects an upper lane merging into the commit node.
    MergeIn,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    pub from_lane: usize,
    pub to_lane: usize,
    pub color_index: usize,
    pub kind: GraphEdgeKind,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GraphRow {
    pub commit: CommitSummary,
    pub lane: usize,
    pub color_index: usize,
    pub has_incoming: bool,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitGraph {
    pub rows: Vec<GraphRow>,
    pub max_lanes: usize,
}

#[derive(Debug, Clone)]
struct ActiveLane {
    expected_oid: String,
    color_index: usize,
}

/// Computes visual lanes and connecting edges for a topologically ordered list of commits
/// (newest commit first, as produced by `git log --topo-order` / `git2::Sort::TOPOLOGICAL`).
pub fn build_commit_graph(commits: Vec<CommitSummary>) -> CommitGraph {
    let mut active_lanes: Vec<Option<ActiveLane>> = Vec::new();
    let mut rows = Vec::with_capacity(commits.len());
    let mut max_lanes = 1usize;
    let mut next_color = 0usize;

    for commit in commits {
        let mut edges = Vec::new();

        // Find all active lanes expecting this commit (multiple when branches converged into it).
        let matching_indices: Vec<usize> = active_lanes
            .iter()
            .enumerate()
            .filter_map(|(idx, slot)| {
                slot.as_ref()
                    .filter(|lane| lane.expected_oid == commit.oid)
                    .map(|_| idx)
            })
            .collect();

        let has_incoming = !matching_indices.is_empty();

        let (lane_idx, color_index) = if let Some(&primary) = matching_indices.first() {
            let color = active_lanes[primary]
                .as_ref()
                .map(|l| l.color_index)
                .unwrap_or(0);

            // Secondary lanes expecting the same commit merge into `primary`.
            for &other_idx in matching_indices.iter().skip(1) {
                if let Some(other) = active_lanes[other_idx].take() {
                    edges.push(GraphEdge {
                        from_lane: other_idx,
                        to_lane: primary,
                        color_index: other.color_index,
                        kind: GraphEdgeKind::MergeIn,
                    });
                }
            }
            (primary, color)
        } else {
            let idx = allocate_lane(&mut active_lanes);
            let color = next_color;
            next_color = next_color.wrapping_add(1);
            active_lanes[idx] = Some(ActiveLane {
                expected_oid: commit.oid.clone(),
                color_index: color,
            });
            (idx, color)
        };

        // Pass-through edges for all other active lanes.
        for (idx, slot) in active_lanes.iter().enumerate() {
            if idx == lane_idx {
                continue;
            }
            if let Some(lane) = slot {
                edges.push(GraphEdge {
                    from_lane: idx,
                    to_lane: idx,
                    color_index: lane.color_index,
                    kind: GraphEdgeKind::PassThrough,
                });
            }
        }

        // Advance the primary lane to the first parent, and spawn/reuse lanes for merge parents.
        if let Some(first_parent) = commit.parents.first() {
            active_lanes[lane_idx] = Some(ActiveLane {
                expected_oid: first_parent.clone(),
                color_index,
            });
            edges.push(GraphEdge {
                from_lane: lane_idx,
                to_lane: lane_idx,
                color_index,
                kind: GraphEdgeKind::ToParent,
            });
        } else {
            // Root commit: lane ends here.
            active_lanes[lane_idx] = None;
        }

        for parent_oid in commit.parents.iter().skip(1) {
            if let Some((existing_idx, existing_color)) =
                active_lanes.iter().enumerate().find_map(|(i, s)| {
                    s.as_ref()
                        .filter(|l| &l.expected_oid == parent_oid)
                        .map(|l| (i, l.color_index))
                })
            {
                edges.push(GraphEdge {
                    from_lane: lane_idx,
                    to_lane: existing_idx,
                    color_index: existing_color,
                    kind: GraphEdgeKind::ToParent,
                });
            } else {
                let target_idx = allocate_lane(&mut active_lanes);
                let branch_color = next_color;
                next_color = next_color.wrapping_add(1);
                active_lanes[target_idx] = Some(ActiveLane {
                    expected_oid: parent_oid.clone(),
                    color_index: branch_color,
                });
                edges.push(GraphEdge {
                    from_lane: lane_idx,
                    to_lane: target_idx,
                    color_index: branch_color,
                    kind: GraphEdgeKind::ToParent,
                });
            }
        }

        // Trim trailing empty slots so max_lanes reflects true concurrent width.
        while matches!(active_lanes.last(), Some(None)) {
            active_lanes.pop();
        }
        max_lanes = max_lanes.max(lane_idx + 1).max(active_lanes.len());

        rows.push(GraphRow {
            commit,
            lane: lane_idx,
            color_index,
            has_incoming,
            edges,
        });
    }

    CommitGraph { rows, max_lanes }
}

fn allocate_lane(lanes: &mut Vec<Option<ActiveLane>>) -> usize {
    if let Some(pos) = lanes.iter().position(|slot| slot.is_none()) {
        pos
    } else {
        lanes.push(None);
        lanes.len() - 1
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_commit(oid: &str, parents: &[&str]) -> CommitSummary {
        CommitSummary {
            oid: oid.to_string(),
            short_oid: oid.chars().take(7).collect(),
            message_summary: format!("commit {oid}"),
            message_body: None,
            author_name: "Dev".to_string(),
            author_email: "dev@example.com".to_string(),
            timestamp: 1_700_000_000,
            parents: parents.iter().map(|p| (*p).to_string()).collect(),
            refs: vec![],
        }
    }

    #[test]
    fn linear_history_stays_on_single_lane() {
        let commits = vec![
            make_commit("c3", &["c2"]),
            make_commit("c2", &["c1"]),
            make_commit("c1", &[]),
        ];

        let graph = build_commit_graph(commits);
        assert_eq!(graph.max_lanes, 1);
        assert_eq!(graph.rows.len(), 3);
        assert!(graph.rows.iter().all(|r| r.lane == 0));
        assert!(graph.rows.iter().all(|r| r.color_index == 0));
        assert!(!graph.rows[0].has_incoming);
        assert!(graph.rows[1].has_incoming);
        assert!(graph.rows[2].has_incoming);
    }

    #[test]
    fn merge_commit_opens_and_collapses_lane() {
        let commits = vec![
            make_commit("m", &["a", "b"]),
            make_commit("b", &["base"]),
            make_commit("a", &["base"]),
            make_commit("base", &[]),
        ];

        let graph = build_commit_graph(commits);
        assert_eq!(graph.max_lanes, 2);
        assert_eq!(graph.rows[0].lane, 0); // m
        assert!(!graph.rows[0].has_incoming);
        assert_eq!(graph.rows[1].lane, 1); // b
        assert!(graph.rows[1].has_incoming);
        assert_eq!(graph.rows[2].lane, 0); // a
        assert!(graph.rows[2].has_incoming);
        assert_eq!(graph.rows[3].lane, 0); // base
        assert!(graph.rows[3].has_incoming);

        // `base` should receive a MergeIn edge from lane 1 into lane 0 with lane 1's color.
        let b_color = graph.rows[1].color_index;
        assert!(graph.rows[3].edges.iter().any(|e| {
            e.kind == GraphEdgeKind::MergeIn
                && e.from_lane == 1
                && e.to_lane == 0
                && e.color_index == b_color
        }));
    }

    #[test]
    fn parallel_unmerged_heads_allocate_distinct_lanes_and_converge() {
        // Two independent branch tips (`feat2`, `feat1`) sharing `main` as common ancestor.
        let commits = vec![
            make_commit("feat2", &["main"]),
            make_commit("feat1", &["main"]),
            make_commit("main", &["root"]),
            make_commit("root", &[]),
        ];

        let graph = build_commit_graph(commits);
        assert_eq!(graph.max_lanes, 2);

        // Both branch tips have no incoming line from above.
        assert_eq!(graph.rows[0].lane, 0);
        assert!(!graph.rows[0].has_incoming);
        assert_eq!(graph.rows[1].lane, 1);
        assert!(!graph.rows[1].has_incoming);
        assert_ne!(graph.rows[0].color_index, graph.rows[1].color_index);

        // While rendering `feat1`, lane 0 (`feat2` -> `main`) must pass straight through.
        assert!(graph.rows[1].edges.iter().any(|e| {
            e.kind == GraphEdgeKind::PassThrough && e.from_lane == 0 && e.to_lane == 0
        }));

        // `main` converges lane 1 into lane 0 and keeps lane 0's color down to `root`.
        assert_eq!(graph.rows[2].lane, 0);
        assert!(graph.rows[2].has_incoming);
        assert_eq!(graph.rows[2].color_index, graph.rows[0].color_index);
        assert!(graph.rows[2].edges.iter().any(|e| {
            e.kind == GraphEdgeKind::MergeIn && e.from_lane == 1 && e.to_lane == 0
        }));

        assert_eq!(graph.rows[3].lane, 0);
        assert!(graph.rows[3].has_incoming);
        assert_eq!(graph.rows[3].color_index, graph.rows[0].color_index);
    }
}
