import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { AuthError, ConflictError, NotFoundError, type SplitSmartStore } from './store.ts';
import { extractBillFromBase64 } from './ocr.ts';
import { generateTripPlan } from './tripPlanner.ts';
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

export function createApiApp(db: SplitSmartStore) {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  const isServerless = Boolean(
    process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT
  );

  const sseClients = new Map<string, Set<Response>>();
  const broadcast = (groupId: string, eventType: string) => {
    const set = sseClients.get(groupId);
    if (!set || set.size === 0) return;
    const payload = JSON.stringify({ groupId, eventType, ts: Date.now() });
    for (const res of set) {
      res.write(`event: update\ndata: ${payload}\n\n`);
    }
  };

  const getCurrentUser = async (req: Request): Promise<User | null> => {
    const token = extractSessionToken(req);
    return db.getUserByToken(token);
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'splitsmart',
      database: db.backend,
      realtime: isServerless ? 'polling' : 'sse',
    });
  });

  // Auth routes
  app.get('/api/auth/me', async (req, res, next) => {
    try {
      res.json({ user: await getCurrentUser(req) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/signup', async (req, res, next) => {
    try {
      const { user, token } = await db.signup(req.body ?? {});
      setSessionCookie(res, token);
      res.status(201).json({ user, token });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const { user, token } = await db.login(req.body ?? {});
      setSessionCookie(res, token);
      res.json({ user, token });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', async (req, res, next) => {
    try {
      const token = extractSessionToken(req);
      await db.logout(token);
      clearSessionCookie(res);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/auth/me', async (req, res, next) => {
    try {
      const current = await getCurrentUser(req);
      if (!current) throw new AuthError('Please sign in first.');
      const user = await db.updateUserProfile(current.id, req.body ?? {});
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/groups/:groupId/events', async (req, res, next) => {
    try {
      const user = await getCurrentUser(req);
      await db.assertUserCanAccessGroup(req.params.groupId, user);
    } catch (err) {
      next(err);
      return;
    }

    const { groupId } = req.params;
    if (isServerless) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.write(`event: mode\ndata: ${JSON.stringify({ groupId, mode: 'polling' })}\n\n`);
      res.end();
      return;
    }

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

  app.get('/api/groups', async (req, res, next) => {
    try {
      const user = await getCurrentUser(req);
      res.json({ groups: await db.listGroups(user?.id ?? null) });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/groups/code/:code', async (req, res, next) => {
    try {
      const user = await getCurrentUser(req);
      if (!user) throw new AuthError('Please sign in first to view or join a group.');
      const detail = await db.getGroupDetailByCode(req.params.code);
      await db.assertUserCanAccessGroup(detail.group.id, user);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/join', async (req, res, next) => {
    try {
      const user = await getCurrentUser(req);
      if (!user) throw new AuthError('Please sign in first to join a group.');
      const { code, memberName, upiId } = (req.body ?? {}) as {
        code?: string;
        memberName?: string;
        upiId?: string;
      };
      if (!code || !code.trim()) {
        throw new SplitValidationError('Enter a valid Group ID (e.g., SS-4829).');
      }
      const result = await db.joinGroupByCode(code, memberName, upiId, user);
      if (result.added) broadcast(result.detail.group.id, 'member_joined');
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups', async (req, res, next) => {
    try {
      const user = await getCurrentUser(req);
      if (!user) throw new AuthError('Please sign in first to create a group.');
      const detail = await db.createGroup(req.body ?? {}, user);
      res.status(201).json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/groups/:groupId', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      res.json(await db.getGroupDetail(req.params.groupId));
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/groups/:groupId', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      const group = await db.updateGroup(req.params.groupId, req.body ?? {});
      broadcast(req.params.groupId, 'group_updated');
      res.json({ group });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/groups/:groupId', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      await db.deleteGroup(req.params.groupId);
      broadcast(req.params.groupId, 'group_deleted');
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/members', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      const member = await db.addMember(req.params.groupId, req.body ?? {});
      broadcast(req.params.groupId, 'member_added');
      res.status(201).json({ member });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/groups/:groupId/members/:memberId', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      const member = await db.updateMember(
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

  app.delete('/api/groups/:groupId/members/:memberId', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      await db.removeMember(req.params.groupId, req.params.memberId);
      broadcast(req.params.groupId, 'member_removed');
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/expenses', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      const expense = await db.createExpense(req.params.groupId, req.body as ExpensePayload);
      broadcast(req.params.groupId, 'expense_created');
      res.status(201).json({ expense });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/groups/:groupId/expenses/:expenseId', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      const expense = await db.updateExpense(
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

  app.post('/api/groups/:groupId/expenses/:expenseId/repeat', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      const expense = await db.repeatExpense(req.params.groupId, req.params.expenseId);
      broadcast(req.params.groupId, 'expense_repeated');
      res.status(201).json({ expense });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/groups/:groupId/expenses/:expenseId', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      await db.deleteExpense(req.params.groupId, req.params.expenseId);
      broadcast(req.params.groupId, 'expense_deleted');
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/settlements', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      const settlement = await db.createSettlement(req.params.groupId, req.body ?? {});
      broadcast(req.params.groupId, 'settlement_created');
      res.status(201).json({ settlement });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/groups/:groupId/settlements/:settlementId/verify', async (req, res, next) => {
    try {
      const user = await getCurrentUser(req);
      await db.assertUserCanAccessGroup(req.params.groupId, user);
      const settlement = await db.verifySettlement(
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

  app.post('/api/groups/:groupId/settlements/:settlementId/reject', async (req, res, next) => {
    try {
      const user = await getCurrentUser(req);
      await db.assertUserCanAccessGroup(req.params.groupId, user);
      const { reason } = (req.body ?? {}) as { reason?: string };
      const settlement = await db.rejectSettlement(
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

  app.delete('/api/groups/:groupId/settlements/:settlementId', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      await db.deleteSettlement(req.params.groupId, req.params.settlementId);
      broadcast(req.params.groupId, 'settlement_deleted');
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/groups/:groupId/export.csv', async (req, res, next) => {
    try {
      await db.assertUserCanAccessGroup(req.params.groupId, await getCurrentUser(req));
      const detail = await db.getGroupDetail(req.params.groupId);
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

  app.post('/api/ai/trip-plan', async (req, res, next) => {
    try {
      const user = await getCurrentUser(req);
      if (!user) {
        throw new AuthError('Please sign in first to use the AI Trip Planner.');
      }
      const plan = await generateTripPlan(req.body ?? {});
      res.json(plan);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/reset', async (req, res, next) => {
    try {
      const user = await getCurrentUser(req);
      if (!user) throw new AuthError('Please sign in first.');
      const result = await db.resetDemoData(user.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: 'Uploaded image is too large. Please try a smaller photo.',
      });
      return;
    }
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
