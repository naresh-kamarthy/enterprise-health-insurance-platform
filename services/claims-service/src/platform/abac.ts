// The generic ABAC engine lives in @ehim/security so every domain service can
// adopt attribute-based authorization. This module re-exports it for the
// existing claims import sites; claims-specific policy rules stay in
// ./abac.policies.ts.
export * from '@ehim/security/abac'
