pub mod ports;
pub mod slices;

pub use ports::{
    AuthResolverPort, ConfigStorePort, GitCommandPort, GitQueryPort, RemoteHostingPort,
    SecretStorePort,
};
