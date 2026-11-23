---
name: stack-spring
description: Java and Spring Boot engineering pack — layering, REST API design, validation and error handling, persistence and transactions, security, configuration, testing, and quality commands. Use when working on a Spring Boot service.
paths: ["**/*.java", "**/pom.xml", "**/build.gradle", "**/build.gradle.kts", "**/application*.yml", "**/application*.yaml", "**/application*.properties"]
user-invocable: false
---

# Stack pack: Java + Spring Boot

## First, check versions and setup
- Build tool: `pom.xml` + `mvnw`, or `build.gradle(.kts)` + `gradlew`. Always use the wrapper. Respect module boundaries in multi-module builds.
- Spring Boot version and Java release (`<java.version>`, Gradle toolchain). Use only APIs of that version:
  - Boot 2.x uses `javax.*`; Boot 3.x and later use `jakarta.*`.
  - Boot 4.x brings Spring Framework 7, Spring Security 7, and Jackson 3 (`tools.jackson.*` packages; `jackson-annotations` stays in `com.fasterxml.jackson.annotation`). Several starters were renamed (e.g. `spring-boot-starter-web` → `spring-boot-starter-webmvc`). Read the official migration guide before touching dependencies.
- Follow what the project uses for Lombok, MapStruct, records, and null-safety annotations.

## Architecture
- Follow the existing structure (package-by-feature or package-by-layer). Typical flow: `controller` (HTTP only) → `service` (business rules, transactions) → `repository` (persistence). Controllers never call repositories or return entities.
- DTOs (records preferred) at the API boundary; never expose JPA entities in responses or bind requests to them. Map explicitly (MapStruct or manual, as the project does).
- Constructor injection only; no field injection. Beans stateless.
- Typed configuration with `@ConfigurationProperties` (validated) and profiles. No hardcoded URLs or credentials.

## API design (this service as provider)
- The contract (OpenAPI/springdoc or `docs/API_CONTRACT.md`) is a promise. No breaking change (renamed/removed fields, changed types or status codes) without versioning and approval. Update the spec in the same change.
- Bean Validation on inputs (`@Valid`, constraints), including path and query parameters.
- Centralized error handling with `@RestControllerAdvice` and one consistent error envelope (`ProblemDetail` if the project uses it). Correct status codes; no stack traces or internal messages in responses.
- Bounded pagination and filtering. Idempotency where clients may retry.

## Persistence and transactions
- `@Transactional` on service methods (`readOnly = true` for queries). Beware self-invocation (the proxy is bypassed) and transactions that wrap remote calls.
- Prevent N+1 (fetch joins, entity graphs, projections) and lazy loading outside transactions; know the project's `spring.jpa.open-in-view` setting.
- Schema changes only through the migration tool in use (Flyway/Liquibase). Never edit an applied migration. Migrations need approval.
- Parameter binding only; never concatenate input into SQL/JPQL.

## Security
- Authorization on the server for every endpoint or method (Spring Security rules, `@PreAuthorize`) plus object-level ownership checks (prevent IDOR).
- CORS explicit and minimal. CSRF decision consistent with the auth model (cookie sessions need protection).
- Secrets from environment or a secret manager, never committed in `application*.yml`.
- SLF4J logging without tokens, passwords, documents, or full payloads with personal data. Mask identifiers when required.

## Testing
- JUnit 5 + AssertJ + Mockito.
- Slice tests: `@WebMvcTest` for controllers (status codes, validation, error envelope, security rules) and `@DataJpaTest` for queries. `@SpringBootTest` sparingly.
- Testcontainers when database behavior matters, if the project already uses or approves it.
- Assert the contract: JSON field names, types, and error bodies.

## Quality gates (quality.conf rows; use only plugins/tasks the build defines)
```
# Maven
api | . | format | ./mvnw -q -B spotless:check
api | . | lint   | ./mvnw -q -B checkstyle:check
api | . | test   | ./mvnw -q -B test
api | . | build  | ./mvnw -q -B verify -DskipTests
# Gradle
api | . | format | ./gradlew spotlessCheck
api | . | test   | ./gradlew test
api | . | build  | ./gradlew build -x test
```
- Include `format`/`lint` rows only when Spotless/Checkstyle (or equivalents) are configured.
- No `format-file` row unless the project has a per-file formatter; Spotless is project-wide.
- In Git Bash `./mvnw` works on Windows; in PowerShell use `mvnw.cmd`.

## Review checklist
- [ ] No entity exposed; request DTOs validated
- [ ] Authorization and object ownership checked server-side
- [ ] Transaction boundaries correct; no N+1 introduced
- [ ] Consistent error mapping; no internal details leaked
- [ ] Spec/contract updated; no breaking change without approval
- [ ] New migration added (never an applied one edited) when the schema changes
- [ ] Tests for new behavior and its error paths
