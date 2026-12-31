use serde::{Deserialize, Serialize};

/// Default idle timeout (2.5 minutes) after which the on-demand `llama-server`
/// sidecar shuts down automatically to return 100% of its RAM to the OS.
pub const DEFAULT_AI_IDLE_TIMEOUT_SECS: u64 = 150;

/// Quantized GGUF tiers offered inside GitLoom for 100% local, private assistance.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum AiModelTier {
    /// Recommended tier: Qwen2.5-Coder-1.5B-Instruct Q4_K_M (~980 MB disk, ~1.2 GB temporary RAM).
    #[default]
    Light,
    /// Fast / low-RAM tier: Qwen2.5-Coder-0.5B-Instruct Q4_K_M (~390 MB disk, ~550 MB temporary RAM).
    Ultralight,
}

impl AiModelTier {
    pub const fn all() -> [AiModelTier; 2] {
        [AiModelTier::Light, AiModelTier::Ultralight]
    }

    pub const fn as_slug(self) -> &'static str {
        match self {
            AiModelTier::Light => "light",
            AiModelTier::Ultralight => "ultralight",
        }
    }

    pub fn spec(self) -> AiModelSpec {
        match self {
            AiModelTier::Light => AiModelSpec {
                tier: AiModelTier::Light,
                label: "Qwen 2.5 Coder 1.5B (Ligero · Recomendado)".to_string(),
                model_filename: "Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf".to_string(),
                download_url: "https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf".to_string(),
                approx_disk_mb: 980,
                approx_ram_mb: 1200,
                recommended: true,
                description: "Mejor comprensión de diffs multi-archivo y bloques de conflicto con fusión semántica precisa.".to_string(),
            },
            AiModelTier::Ultralight => AiModelSpec {
                tier: AiModelTier::Ultralight,
                label: "Qwen 2.5 Coder 0.5B (Ultraligero)".to_string(),
                model_filename: "Qwen2.5-Coder-0.5B-Instruct-Q4_K_M.gguf".to_string(),
                download_url: "https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-0.5b-instruct-q4_k_m.gguf".to_string(),
                approx_disk_mb: 390,
                approx_ram_mb: 550,
                recommended: false,
                description: "Respuesta sub-segundo y huella mínima de memoria para equipos con poca RAM.".to_string(),
            },
        }
    }

    pub fn catalog() -> Vec<AiModelSpec> {
        Self::all().into_iter().map(Self::spec).collect()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiModelSpec {
    pub tier: AiModelTier,
    pub label: String,
    pub model_filename: String,
    pub download_url: String,
    pub approx_disk_mb: u32,
    pub approx_ram_mb: u32,
    pub recommended: bool,
    pub description: String,
}

/// Preferred natural language for AI-generated commit messages (eliminates Spanglish mixing).
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum AiOutputLanguage {
    #[default]
    Spanish,
    English,
}

impl AiOutputLanguage {
    pub const fn as_code(self) -> &'static str {
        match self {
            AiOutputLanguage::Spanish => "es",
            AiOutputLanguage::English => "en",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AiRuntimeState {
    #[default]
    NotInstalled,
    Downloading,
    Sleeping,
    Running,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiRuntimeStatus {
    pub preferred_tier: AiModelTier,
    #[serde(default)]
    pub preferred_language: AiOutputLanguage,
    pub state: AiRuntimeState,
    pub sidecar_installed: bool,
    pub installed_tiers: Vec<AiModelTier>,
    pub active_tier: Option<AiModelTier>,
    pub endpoint: Option<String>,
    pub idle_timeout_secs: u64,
    pub catalog: Vec<AiModelSpec>,
}

impl AiRuntimeStatus {
    pub fn unconfigured(preferred_tier: AiModelTier) -> Self {
        Self {
            preferred_tier,
            preferred_language: AiOutputLanguage::default(),
            state: AiRuntimeState::NotInstalled,
            sidecar_installed: false,
            installed_tiers: Vec::new(),
            active_tier: None,
            endpoint: None,
            idle_timeout_secs: DEFAULT_AI_IDLE_TIMEOUT_SECS,
            catalog: AiModelTier::catalog(),
        }
    }

    pub fn is_preferred_tier_ready(&self) -> bool {
        self.sidecar_installed && self.installed_tiers.contains(&self.preferred_tier)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AiDownloadStage {
    Sidecar,
    Model,
    Complete,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiDownloadProgress {
    pub tier: AiModelTier,
    pub stage: AiDownloadStage,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: u8,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConflictResolutionSuggestion {
    pub resolved_content: String,
    pub explanation: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_exposes_light_recommended_and_ultralight_specs() {
        assert_eq!(AiModelTier::default(), AiModelTier::Light);
        let catalog = AiModelTier::catalog();
        assert_eq!(catalog.len(), 2);

        let light = &catalog[0];
        assert_eq!(light.tier, AiModelTier::Light);
        assert!(light.recommended);
        assert_eq!(light.approx_disk_mb, 980);
        assert!(light.model_filename.contains("1.5B"));
        assert!(light.download_url.starts_with("https://huggingface.co/Qwen/"));

        let ultra = &catalog[1];
        assert_eq!(ultra.tier, AiModelTier::Ultralight);
        assert!(!ultra.recommended);
        assert_eq!(ultra.approx_disk_mb, 390);
        assert!(ultra.model_filename.contains("0.5B"));

        let status = AiRuntimeStatus::unconfigured(AiModelTier::Light);
        assert!(!status.is_preferred_tier_ready());
        assert_eq!(status.idle_timeout_secs, 150);
    }

    #[test]
    fn tier_serializes_in_camel_case_matching_frontend_storage() {
        assert_eq!(
            serde_json::to_string(&AiModelTier::Light).unwrap(),
            "\"light\""
        );
        assert_eq!(
            serde_json::to_string(&AiModelTier::Ultralight).unwrap(),
            "\"ultralight\""
        );
    }
}
