import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { AuthError, ConflictError, NotFoundError, SplitSmartDB } from './db.ts';
import { extractBillFromBase64 } from './ocr.ts';
import { SplitValidationError, formatRupeesInput } from '../shared/splitEngine.ts';
import type { ExpensePayload, User } from '../shared/types.ts';

const COOKIE_NAME = 'splitsmart_session';

function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === COOKIE_NAME) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

function setSessionCookie(res: Response, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(
      token
    )}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`
  );
}

export function createApiApp(db: SplitSmartDB) {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  const sseClients = new Map<string, Set<Response>>();
  const broadcast = (groupId: string, eventType: string) => {
    const set = sseClients.get(groupId);
    if (!set || set.size === 0) return;
    const payload = JSON.stringify({ groupId, eventType, ts: Date.now() });
    for (const res of set) {
      res.write(`event: update\ndata: ${payload}\n\n`);
    }
  };

  const getCurrentUser = (req: Request): User | null => {
    const token = extractSessionToken(req);
    return db.getUserByToken(token);
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'splitsmart' });
  });

  // Auth routes
  app.get('/api/auth/me', (req, res) => {
    res.json({ user: getCurrentUser(req) });
  });

  app.post('/api/auth/signup', (req, res, next) => {
    try {
      const { user, token } = db.signup(req.body ?? {});
      setSessionCookie(res, token);
      res.status(201).json({ user, token });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', (req, res, next) => {
    try {
      const { user, token } = db.login(req.body ?? {});
      setSessionCookie(res, token);
      res.json({ user, token });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractSessionToken(req);
    db.logout(token);
    clearSessionCookie(res);
    res.status(204).send();
  });

  app.patch('/api/auth/me', (req, res, next) => {
    try {
      const current = getCurrentUser(req);
      if (!current) throw new AuthError('Please sign in first.');
      const user = db.updateUserProfile(current.id, req.body ?? {});
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/groups/:groupId/events', (req, res) => {
    const { groupId } = req.params;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    if (!sseClients.has(groupId)) sseClients.set(groupId, new Set());
    sseClients.get(groupId)!.add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ groupId })}\n\n`);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      const set = sseClients.get(groupId);
      if (set) {
        set.delete(res);
        if (set.size === 0) sseClients.delete(groupId);
      }
    });
  });

  app.get('/api/groups', (req, res) => {
    const user = getCurrentUser(req);
    res.json({ groups: db.listGroups(user?.id ?? null) });
  });

  app.get('/api/groups/code/:code', (req, res, next) => {
    try {
      res.json(db.getGroupDetailByCode(req.params.code));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/join', (req, res, next) => {
    try {
      const user = getCurrentUser(req);
      const { code, memberName, upiId } = (req.body ?? {}) as {
        code?: string;
        memberName?: string;
        upiId?: string;
      };
      if (!code || !code.trim()) {
        throw new SplitValidationError('Enter a valid Group ID (e.g., SS-4829).');
      }
      const result = db.joinGroupByCode(code, memberName, upiId, user);
      if (result.added) broadcast(result.detail.group.id, 'member_joined');
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups', (req, res, next) => {
    try {
      const user = getCurrentUser(req);
      const detail = db.createGroup(req.body ?? {}, user);
      res.status(201).json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/groups/:groupId', (req, res, next) => {
    try {
      res.json(db.getGroupDetail(req.params.groupId));
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/groups/:groupId', (req, res, next) => {
    try {
      const group = db.updateGroup(req.params.groupId, req.body ?? {});
      broadcast(req.params.groupId, 'group_updated');
      res.json({ group });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/groups/:groupId', (req, res, next) => {
    try {
      db.deleteGroup(req.params.groupId);
      broadcast(req.params.groupId, 'group_deleted');
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/members', (req, res, next) => {
    try {
      const member = db.addMember(req.params.groupId, req.body ?? {});
      broadcast(req.params.groupId, 'member_added');
      res.status(201).json({ member });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/groups/:groupId/members/:memberId', (req, res, next) => {
    try {
      const member = db.updateMember(
        req.params.groupId,
        req.params.memberId,
        req.body ?? {}
      );
      broadcast(req.params.groupId, 'member_updated');
      res.json({ member });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/groups/:groupId/members/:memberId', (req, res, next) => {
    try {
      db.removeMember(req.params.groupId, req.params.memberId);
      broadcast(req.params.groupId, 'member_removed');
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/expenses', (req, res, next) => {
    try {
      const expense = db.createExpense(req.params.groupId, req.body as ExpensePayload);
      broadcast(req.params.groupId, 'expense_created');
      res.status(201).json({ expense });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/groups/:groupId/expenses/:expenseId', (req, res, next) => {
    try {
      const expense = db.updateExpense(
        req.params.groupId,
        req.params.expenseId,
        req.body as ExpensePayload
      );
      broadcast(req.params.groupId, 'expense_updated');
      res.json({ expense });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/expenses/:expenseId/repeat', (req, res, next) => {
    try {
      const expense = db.repeatExpense(req.params.groupId, req.params.expenseId);
      broadcast(req.params.groupId, 'expense_repeated');
      res.status(201).json({ expense });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/groups/:groupId/expenses/:expenseId', (req, res, next) => {
    try {
      db.deleteExpense(req.params.groupId, req.params.expenseId);
      broadcast(req.params.groupId, 'expense_deleted');
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/settlements', (req, res, next) => {
    try {
      const settlement = db.createSettlement(req.params.groupId, req.body ?? {});
      broadcast(req.params.groupId, 'settlement_created');
      res.status(201).json({ settlement });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/settlements/:settlementId/verify', (req, res, next) => {
    try {
      const user = getCurrentUser(req);
      const settlement = db.verifySettlement(
        req.params.groupId,
        req.params.settlementId,
        user
      );
      broadcast(req.params.groupId, 'settlement_verified');
      res.json({ settlement });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/settlements/:settlementId/reject', (req, res, next) => {
    try {
      const user = getCurrentUser(req);
      const { reason } = (req.body ?? {}) as { reason?: string };
      const settlement = db.rejectSettlement(
        req.params.groupId,
        req.params.settlementId,
        reason,
        user
      );
      broadcast(req.params.groupId, 'settlement_rejected');
      res.json({ settlement });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/groups/:groupId/settlements/:settlementId', (req, res, next) => {
    try {
      db.deleteSettlement(req.params.groupId, req.params.settlementId);
      broadcast(req.params.groupId, 'settlement_deleted');
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/groups/:groupId/export.csv', (req, res, next) => {
    try {
      const detail = db.getGroupDetail(req.params.groupId);
      const memberMap = new Map(detail.members.map((m) => [m.id, m.name]));
      const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;

      const lines = [
        ['Type', 'Date', 'Title / Method', 'Category', 'Paid By / From', 'Split / To', 'Amount (INR)', 'Status', 'Notes'].join(','),
      ];

      for (const exp of detail.expenses) {
        const payer = memberMap.get(exp.paidByMemberId) ?? 'Unknown';
        const splitDesc = exp.splits
          .map((s) => `${memberMap.get(s.memberId) ?? 'Unknown'}: ₹${formatRupeesInput(s.amountPaise)}`)
          .join('; ');
        lines.push(
          [
            'Expense',
            exp.date,
            esc(exp.title),
            exp.category,
            esc(payer),
            esc(splitDesc),
            formatRupeesInput(exp.amountPaise),
            'confirmed',
            esc(exp.notes),
          ].join(',')
        );
      }

      for (const s of detail.settlements) {
        lines.push(
          [
            'Settlement',
            s.date,
            esc(s.method),
            'settlement',
            esc(memberMap.get(s.fromMemberId) ?? 'Unknown'),
            esc(memberMap.get(s.toMemberId) ?? 'Unknown'),
            formatRupeesInput(s.amountPaise),
            s.status,
            esc(s.note),
          ].join(',')
        );
      }

      const safeName = detail.group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}-splitsmart.csv"`);
      res.send(lines.join('\n'));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/ocr', async (req, res, next) => {
    try {
      const { imageBase64 } = (req.body ?? {}) as { imageBase64?: string };
      if (!imageBase64) {
        throw new SplitValidationError('Please upload a bill image first.');
      }
      const result = await extractBillFromBase64(imageBase64);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/reset', (_req, res, next) => {
    try {
      db.db.exec('DELETE FROM groups;');
      const activeGroup = db.seedDemoData();
      res.json({ groups: db.listGroups(null), activeGroup });
    } catch (err) {
      next(err);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SplitValidationError) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof AuthError) {
      res.status(401).json({ error: err.message });
      return;
    }
    if (err instanceof NotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    if (err instanceof ConflictError) {
      res.status(409).json({ error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
