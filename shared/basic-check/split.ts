// The script splitter lives in the backend (backend/src/utils/basic-check/split.ts): the backend is
// built from its own folder (Docker context ./backend), so the one copy must be there. Clients import it
// through this file. Contract: shared/rule-fixtures/script-split.json.
export * from "../../backend/src/utils/basic-check/split";
