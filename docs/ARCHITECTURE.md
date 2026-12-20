# devizee-lite Architecture

```mermaid
graph TD
  Client[Frontend Client] -->|API / IPC| Core[Project Core Engine]
  Core --> Storage[(Data Persistence)]
```

## Component Breakdown
- **Client**: UI presentation layer
- **Core**: Business logic
- **Storage**: File system and database
