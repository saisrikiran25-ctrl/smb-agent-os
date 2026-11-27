// Load apps/api/.env (GEMINI_API_KEY, DEMO_BUSINESS_NAME, ...) before anything reads process.env.
import 'dotenv/config';
import { app } from './app';
import { describeAIEngine } from './ai';

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  const ai = describeAIEngine();
  console.log(`SMB-Agent-OS API Server running on port ${PORT}`);
  console.log(`Business vertical: ${ai.vertical} | AI engine: ${ai.engine}${ai.model ? ` (${ai.model})` : ''}`);
});
