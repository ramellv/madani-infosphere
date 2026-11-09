# AGENTS.md — Madani Infosphere

## 1. Project Overview

Madani Infosphere is an internal Enterprise Content Management / Knowledge Management System for Yayasan Madani Berkelanjutan.

The project is developed as part of a thesis using Rapid Application Development (RAD).

Core methods and technologies include:
- Next.js
- React
- TypeScript
- Tailwind CSS
- Express.js
- MariaDB/MySQL
- FastAPI
- TF-IDF
- Cosine Similarity
- Indonesian text preprocessing with PySastrawi where applicable

---

## 2. Repository Structure

The repository is organized into:

- frontend/ — Next.js frontend application
- backend/ — Express.js backend API
- search-service/ — FastAPI search service
- docs/ — project documentation and specifications
- schema.sql — current database schema
- seed.sql — current database seed data

Do not recreate the project from scratch.

Always inspect the existing implementation before introducing structural changes.

---

## 3. Source of Truth

Use the following sources according to their purpose:

### Product requirements
docs/prd-v0.2.md

This is the primary product specification.

### Database
schema.sql

This is the current database schema source of truth.

### Initial data
seed.sql

This is the current seed data source.

### Technical decisions
docs/keputusan-teknis.md

Use this for project-specific technical decisions when available.

Do not silently override or reconcile conflicts between these sources.

If a conflict exists, report it explicitly before making a structural change.

---

## 4. Current Technology Stack

### Frontend

- Next.js 16.x
- React 19.x
- TypeScript
- Tailwind CSS 4
- App Router

### Backend

- Node.js
- Express.js 5.x
- CommonJS
- MySQL2
- JWT
- bcryptjs
- Zod
- Multer

### Search Service

- Python
- FastAPI
- MySQL/MariaDB connector
- TF-IDF
- Cosine Similarity

### Database

- MariaDB/MySQL
- Database name: madani_infosphere

Do not replace the existing stack unless explicitly instructed.

---

## 5. Architecture

The intended architecture is:

Browser
  -> Next.js Frontend
  -> Express Backend
  -> MariaDB/MySQL

Express Backend
  -> local File Storage

Express Backend
  -> FastAPI Search Service
  -> MariaDB/MySQL

The search service is an internal service and should not be exposed directly to end users.

Preserve this architecture unless a concrete technical requirement requires a change.

---

## 6. User Roles

The application has three primary roles defined in the database schema and RBAC matrix:

- Super Admin (Role 3): Full system administration, Kelola Sistem (User/Role/Division/Master), and Trash & Restoration.
- Admin (Role 1): Cross-divisional document management, Full CRUD Whats Up Madani, Full CRUD Contact Person.
- Staff (Role 2): Own division document management, Full CRUD Whats Up Madani, Full CRUD Contact Person, self password reset.

Authorization must be based on the user's role.

A user's division represents organizational ownership/origin and must not automatically be treated as the authorization mechanism unless explicitly specified by the PRD.

Staff, Admin, and Super Admin permissions must follow the system specifications and RBAC matrix.

---

## 7. Important Routes

The PRD defines the following main routes:

- /login
- /dashboard
- /sop
- /program
- /knowledge-center
- /pengaturan
- /kelola-sistem
- /kelola-contact-person
- /403

Do not create duplicate routes with different naming conventions without a documented reason.

---

## 8. Design Tokens

The primary brand button color is:

#805534

Use the design tokens defined in the PRD instead of introducing arbitrary colors.

The PRD currently defines:
- brand brown
- green tokens
- typography variables

Avoid hardcoding colors repeatedly when a shared token can be used.

---

## 9. API Conventions

Follow the conventions defined in docs/prd-v0.2.md.

General rules:

- API base path: /api
- JSON responses for normal API requests
- multipart/form-data for file uploads
- use snake_case for API field naming where specified
- use UTC for backend/database time handling
- parameterized SQL queries
- success response format:

{ "data": ... }

- error response format:

{ "error": { "code": "...", "message": "...", "details": ... } }

Do not introduce a conflicting API response format without an explicit architectural decision.

---

## 10. Database Rules

Do not modify schema.sql casually.

Do not create ad-hoc database tables from application code.

Do not rename database columns or tables merely for stylistic reasons.

Always inspect the current schema before writing queries.

Use parameterized queries.

Respect existing foreign keys, indexes, ENUMs, and relationships.

If the application requirement conflicts with the current schema, report the conflict before changing the schema.

---

## 11. Environment and Secrets

Never expose or print:

- database passwords
- JWT secrets
- API keys
- access tokens
- session tokens
- other credentials

Never commit .env files.

Use .env.example for documented environment variables.

Do not modify real .env files unless explicitly instructed.

---

## 12. Dependencies

Do not install new dependencies automatically.

Before introducing a new package:

1. Check whether the functionality already exists in the current dependencies.
2. Check whether the existing stack can solve the requirement.
3. Only introduce a new dependency when there is a clear technical reason.

If a new dependency is necessary, explain why before installing it.

---

## 13. Coding Rules

Before changing code:

1. Inspect the relevant existing files.
2. Understand the existing architecture.
3. Reuse existing utilities/components where appropriate.
4. Avoid unnecessary refactoring.
5. Keep changes scoped to the requested task.
6. Do not rewrite unrelated files.
7. Do not introduce duplicate implementations.

Prefer simple and maintainable solutions appropriate for a thesis project.

---

## 14. Git Rules

The repository uses Git.

Keep changes logically scoped.

Use Conventional Commit style when creating commits, for example:

- feat: add authentication flow
- fix: resolve login validation
- refactor: simplify auth middleware
- docs: update project architecture

Do not commit secrets.

Do not commit generated dependencies or build artifacts.

Before making a large change, inspect the current Git status.

---

## 15. Development Workflow

Development should follow vertical slices.

Preferred sequence:

1. Repository foundation / Module 0
2. Authentication / Module 1
3. Business modules
4. Search and document functionality
5. Testing and refinement

Do not attempt to implement the entire application in one operation.

Each module should be implemented, tested, reviewed, and stabilized before moving to the next major module.

---

## 16. Audit Mode

When explicitly instructed to perform an audit:

- DO NOT modify source files.
- DO NOT install dependencies.
- DO NOT modify database schema.
- DO NOT modify .env.
- DO NOT automatically fix discovered problems.
- Report facts based on repository evidence.
- Clearly distinguish observed facts from recommendations.
- Explicitly report conflicts between PRD and implementation.
- Mark information that cannot be verified as NOT VERIFIED.

---

## 17. Implementation Mode

When explicitly instructed to implement a feature:

- First inspect the relevant existing code.
- Follow the PRD and technical decisions.
- Make the smallest reasonable change.
- Preserve existing working functionality.
- Run relevant lint/build/tests when available.
- Report files changed.
- Report commands/tests executed.
- Report any remaining issues.

Do not silently expand the scope of the task.

---

## 18. Implementation Milestone Status

The foundational and core business modules are fully completed and verified:
- **Module 0:** Repository foundation, environment validation, backend health, CORS, UTC database, design tokens (`#805534`).
- **Module 1:** Authentication, dual-cookie sessions, role guard, dashboard shell, 403, settings.
- **Modules 2–11:** Business modules (SOP, Program, Knowledge Center, Whats Up Madani, Contact Person, Kelola Sistem, Trash & Restore, Search Service).
- **Batch 1 RBAC:** Granular role-based access control and password verification (CLOSED).
- **Tahap C:** UI container and layout consistency.
- **Tahap D1:** Dashboard Dokumen Terbaru widget.
- **Tahap D2:** Idle Session Timeout 30 Menit, dual-cookie architecture, single-flight silent refresh, multi-tab sync (CLOSED).
- **Tahap D3:** Documentation Corrections across Phases 1–5 (audit, implementation, targeted fixes, and final verification) (CLOSED).
- **Tahap D4 (Dashboard Revisions 1–3):** Dedicated `/dashboard/dokumen` page navigation for "Lihat Semua" (10 items/page within rolling 30-day window), equal-height desktop containers for Dokumen Terbaru and Kalender Madani, and standardized module badge positioning directly below document titles via `getModuleBadgeConfig()` (`V-01`–`V-04` and `V-06`–`V-13` PASS; `V-05` NOT TESTED with >10 actual documents, as `V-07` simulation does not replace multi-page pagination testing with actual data) (CLOSED).

Maintain strict backwards compatibility and avoid regressions when updating or maintaining any module.

---

## 19. Important Instruction

Do not assume that the PRD describes the repository perfectly.

The repository is the evidence for the current implementation.

The PRD is the specification for the desired behavior.

When they differ:

1. Identify the difference.
2. Explain the impact.
3. Do not silently change either one.
4. Ask for or follow an explicit technical/product decision.

The goal is to build Madani Infosphere consistently with its approved requirements while preserving the existing working foundation.
