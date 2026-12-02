# POS Chat Assistants

## Owner Chat Assistant

The Owner chatbot is available on eligible Owner pages. It supports casual conversation and general questions without retrieving Owner documentation. Ambiguous messages are routed through Gemini; clearly system-related messages use the Owner RAG service directly. Follow-ups use only the selected recent conversation context.

Owner system answers use indexed Markdown files under `RAG/owner/`. Retrieval is Owner-only and uses the central index and local chunk cache; it does not use embeddings. If the documentation does not support a workflow, the assistant must state that limitation rather than inventing steps.

The Owner endpoint `/api/ai/owner-rag/chat` requires an authenticated Owner session. Message history remains in browser memory for the current page session and is not stored by the chat service. Gemini credentials remain on the server.

## Sales Summary Chat Assistant

The chat assistant is available only on the owner and manager Sales Summary pages. It retrieves passages from `RAG/reports/sales-summary.docs` and uses Gemini to answer questions about that page and its directly related reports/settings.

For questions about current amounts, the server obtains the authorized Sales Summary report using the date, store, cashier, and time filters currently selected on the page. The assistant can explain those totals but has no access to other report data or other page documentation. Messages are held in browser memory only for the current page session.

Date phrases such as “last month,” “this month,” “last week,” “yesterday,” and explicit dates/ranges are applied to the report query. The assistant's answers are in English.

The API endpoint `/api/ai/sales-summary/chat` requires an authenticated owner or manager session. Gemini credentials remain in the server environment and are never sent to the browser.
