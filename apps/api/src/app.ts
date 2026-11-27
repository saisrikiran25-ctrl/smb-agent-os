import express from 'express';
import cors from 'cors';
import { authRouter } from './routes/auth.routes';
import { workspaceRouter } from './routes/workspace.routes';
import { knowledgeRouter } from './routes/knowledge.routes';
import { approvalRouter } from './routes/approval.routes';
import { workflowRouter } from './routes/workflow.routes';
import { auditRouter } from './routes/audit.routes';
import { evalRouter } from './routes/eval.routes';
import { dashboardRouter } from './routes/dashboard.routes';
import { webhookRouter } from './routes/webhook.routes';
import { describeAIEngine } from './ai';

export const app = express();

app.use(cors());
app.use(express.json());

// Health Check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'smb-agent-os-api', timestamp: new Date().toISOString() });
});

// Public demo configuration: which business the demo runs as and which AI engine is active.
app.get('/api/config', (req, res) => {
  const info = describeAIEngine();
  const travel = info.vertical === 'travel';
  res.json({
    ...info,
    demo_business: travel
      ? {
          companyName: process.env.DEMO_BUSINESS_NAME || 'Demo Travel Advisors (Mumbai)',
          name: process.env.DEMO_OWNER_NAME || 'Travel Desk',
          email: 'owner@demo-travel.local',
          industry: 'Travel & Tourism',
        }
      : {
          companyName: 'Sri Balaji Agro Supplies (Hyderabad)',
          name: 'Venkatesh Rao',
          email: 'venkatesh@balajiagro.in',
          industry: 'Agri-Inputs & Distribution',
        },
  });
});

// Mount Routes
app.use('/api/auth', authRouter);
app.use('/api/workspaces', workspaceRouter);
app.use('/api/knowledge', knowledgeRouter);
app.use('/api/approvals', approvalRouter);
app.use('/api/workflows', workflowRouter);
app.use('/api/audit', auditRouter);
app.use('/api/evaluations', evalRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/webhooks', webhookRouter);

// Global Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled API Error:', err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});
