// The personal dictionary's matcher lives in the backend (built from its own folder); clients import it
// through this file. Plan: docs/engineering/PERSONAL-DICTIONARY-PLAN.md. Contract: shared/rule-fixtures/dictionary.json.
export * from "../../backend/src/utils/basic-check/dictionary";
