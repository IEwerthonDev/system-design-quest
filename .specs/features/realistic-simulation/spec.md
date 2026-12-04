# Feature: realistic-simulation

## Problem

The simulator treated every node the same: a fixed latency per pressure level (35/120/280 ms), load split evenly across every outgoing edge, and availability derived from the count of hot nodes. A player could not learn why a cache matters for p99, why one SQL primary caps writes, or how overload cascades, because the numbers did not behave like production systems.

## Goal

Keep the simulation deterministic and instant, but make it follow the same rules real request flows follow, with numbers in the right order of magnitude.

## Acceptance criteria

- **RS-01** Each component type has a service time, a per-replica capacity, a single-instance availability and a monthly cost in realistic ranges (Redis sub-millisecond and ~100k ops/s, indexed SQL read ~2 ms and write ~8 ms, object storage first byte tens of ms).
- **RS-02** Traffic flows by role: distributors (DNS, LB, gateway, proxy, WAF, rate limiter) route each request to one downstream; compute nodes call each dependency; a cache forwards only misses; queues decouple producers from consumers.
- **RS-03** Reads and writes are tracked separately end to end. With cache-aside, the database receives writes plus read misses, not all reads.
- **RS-04** Node latency grows with utilization following a multi-server queueing approximation; more replicas at the same utilization give a lower wait.
- **RS-05** A node above capacity serves at capacity and fails the excess; downstream sees only served traffic. Gateway retries amplify load on the failing path.
- **RS-06** A queue above its consumers' drain rate builds a backlog and reports lag instead of failing producers.
- **RS-07** End-to-end read and write latency (p50/p95/p99) is the sum of synchronous hops on the path, including network hops; p95/p99 land on the slow branch when that branch carries more than 5%/1% of requests (cache misses decide tail latency).
- **RS-08** Availability is the product of the availability of every node on the path, where n replicas behind health checks give 1-(1-a)^n, a single SQL primary bounds writes, and dropped requests count as errors.
- **RS-09** Traffic levels 1–5 map to realistic tiers (500, 2k, 8k, 25k, 80k RPS).
- **RS-10** The public `SimulationEvaluation` shape stays compatible; new fields are additive (per-node utilization, served/dropped RPS, queue lag, read/write latency, monthly cost).
- **RS-11** Speed never changes results; chaos effects keep working.

## Chaos acceptance criteria

Chaos events change the system the way the real incident would; they never cap availability with a fixed number. A design that would survive the incident in production survives it here.

- **RC-01** Instance crash / host failure removes one instance; a single-instance tier goes down, a replicated tier behind a health-checked load balancer keeps serving. Without health checks the dead instance keeps receiving its share.
- **RC-02** AZ failure keeps managed multi-AZ services, removes a third of fleets with 3+ replicas, and takes down single-instance nodes and unreplicated databases (replicated SQL fails over).
- **RC-03** Region outage leaves only global edge services (DNS, CDN cached hits, multi-region object storage).
- **RC-04** Connection flap fails 20% of first attempts at the target; gateway retries recover them at a latency cost and amplify load.
- **RC-05** High latency adds RTT to client and origin hops; a CDN edge hides it for cached reads.
- **RC-06** Packet loss shows up as TCP retransmission tail latency, not as instant errors.
- **RC-07** Cache stampede sets the hit rate to zero, so the database must absorb every read; a cache that is down falls back to the database instead of failing requests.
- **RC-08** Slow instance hurts less with least-connections balancing and more replicas.
