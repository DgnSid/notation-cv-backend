# CV Evaluator API

Upload a resume (PDF, DOCX or TXT) or paste its text, and get a **score out of 100** with a detailed breakdown, strengths, weaknesses and five practical recommendations.

The grading follows a fixed rubric of nine criteria inspired by Harvard's resume guidelines (structure, style, action verbs, quantified results, relevance of experience, education, leadership, skills, international readability).

Front end: [DgnSid/notation-cv-frontend](https://github.com/DgnSid/notation-cv-frontend)

## How it works

1. **Upload**: files are kept in memory only (Multer, 10 MB max) and never written to disk.
2. **Text extraction**: `pdf-parse` for PDF, `mammoth` for DOCX, plain read for TXT, with clear errors for empty or unsupported files.
3. **Evaluation**: the text is sent to the OpenAI API with a strict output format and a low temperature, so results stay consistent from one run to the next.
4. **Parsing**: the API pulls the total score out of the model's answer and returns it as JSON, with the full evaluation.

## Stack

Node.js, Express, OpenAI API, Multer, pdf-parse, mammoth

## API

| Method | Route | Body | Returns |
|---|---|---|---|
| `POST` | `/evaluate` | `multipart/form-data` with `file`, **or** JSON `{ "text": "..." }` | `{ success, score, evaluation, charCount, source }` |
| `GET` | `/health` | – | service status |
| `GET` | `/test-extract` | – | supported formats |

## Run locally

```bash
npm install
echo "OPENAI_API_KEY=sk-..." > .env
npm run dev      # http://localhost:3000
```

## Author

**Sid Deguenon**, full stack developer — [GitHub](https://github.com/DgnSid) · [LinkedIn](https://linkedin.com/in/sid-deguenon368561313)
