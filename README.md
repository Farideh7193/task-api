# Task API

![CI](https://github.com/Farideh7193/task-api/actions/workflows/ci.yml/badge.svg)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

REST API for task management, built with TypeScript, Express and PostgreSQL.
Storage sits behind a repository interface, so the same API runs against
PostgreSQL in production and against in-memory storage in tests.

## Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20, TypeScript |
| Framework | Express |
| Database | PostgreSQL 16 |
| Tests | Jest, Supertest |
| Delivery | Docker (multi-stage), GitHub Actions |

## Architecture
