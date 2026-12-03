# Incident questionnaire answer presentation correction

The existing In Progress incident design (`#111827` inputs and dark panels) and requested blue answer boxes are the visual reference. `GuardQuestionnaireResponses` styles each question/answer pair independently, preserving long text/line breaks and separating provenance and submission/omission status. The load control and idle/loading/error/empty states are explicit. Independent Guard Notes remain a separate, unchanged field.

`App.jsx` retains the existing authenticated guard-responses GET and report identity guard. New read-state metadata is scoped to the same identity; the render does not show a previous tenant/session's responses while an identity reset effect runs. Late success/error responses cannot change the new context. Failed requests use a generic, credential-free message. No answer is copied into or submitted as Independent Guard Notes.

No changes to Backend, questionnaire binding, report/PDF generation, incident creation/resolution, dispatch, RBAC, patrols or Settings. The presentation component uses React text rendering; it never interpolates HTML. Unit tests execute the actual App loader source with synthetic fetch results, including delayed tenant transitions. Actual Chromium tests render the actual App answer-section JSX/loader with existing App styles and mocked local API responses, not a separately invented UI.

Checks cover 320/360/390/430px and 1440px, multiple/default/custom-provenance rows, long/unbroken/multiline answers, loading/error/empty, optional omission/not submitted, stored-XSS-like text, independent notes and context isolation. Existing report/editor/Settings Chromium suites and regression/build checks remain required. No real provider requests.

STOP at independent merge acceptance. No merge or deployment.
