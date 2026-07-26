# ADR-002: Use Azure Container Apps as the Compute Platform

**Status:** Accepted
**Date:** 2026-07-25
**Related requirements:** C2, NFR-4, NFR-8
**Depends on:** ADR-001

## Context

Having decided on a microservices architecture (ADR-001) targeting Azure (C2), we need a compute platform to run six containerized services plus supporting infrastructure. Candidates: Azure Kubernetes Service (AKS), Azure Container Apps (ACA), Azure App Service (per-service Web Apps for Containers), and Azure Functions (event-driven, for async consumers only).

## Decision

Use **Azure Container Apps** for all backend services. ACA is built on Kubernetes/KEDA/Dapr under the hood but exposes a much simpler control plane: per-service scale rules (including scale-to-zero and Service-Bus-queue-length-based scaling), built-in ingress, and a lighter operational surface than raw AKS.

## Consequences

**Positive**
- Meaningfully less operational complexity than AKS — no cluster node management, upgrades, or networking CNI decisions to make, which keeps the project buildable within a test-harness timeframe.
- Native KEDA-based autoscaling satisfies NFR-4 (independent scaling per service) without hand-rolled HPA configuration.
- Built-in Dapr integration is available later if we want sidecar-based service invocation/pub-sub, without re-platforming.
- Container images are portable — same images can run on AKS later if the project's needs grow (satisfies NFR-8's portability intent for compute, not just data).

**Negative / trade-offs**
- Less low-level control than AKS (no custom CNI, no direct node access) — acceptable, since this project doesn't need it.
- Smaller ecosystem of examples/tools than AKS, which is more ubiquitous in reference material an agent may have seen.

## Alternatives Considered

1. **AKS** — maximum flexibility and closest to "real-world enterprise Kubernetes," but materially higher setup complexity (cluster provisioning, ingress controllers, RBAC) for a 6-service MVP. Rejected for this scope, revisit if the project needs custom networking or a service mesh.
2. **Azure App Service (Web App for Containers) per service** — simpler still, but weaker native support for event-driven autoscaling on Service Bus queue depth, and less idiomatic for a microservice mesh with pub/sub. Rejected.
3. **Azure Functions for everything** — good fit for the Notification Service's event consumers, poor fit for the stateful REST services (Task/Board/Workspace). Rejected as the primary platform; may still be used later purely for the async notification consumer if desired — noted as a future option, not required for v1.
