import { randomUUID } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import { assertSchemaReady } from './db/migrate.js';
import { createProfileRepository } from './profile/profileRepository.js';
import { createProfileService } from './profile/profileService.js';
import { resolveActor } from './auth/resolveActor.js';
import { readSessionCookie, sessionCookie, cookieName } from './auth/cookie.js';
import { minimumPasswordLength } from './auth/passwordPolicy.js';
import { createSessionRepository } from './auth/sessionRepository.js';
import { createSessionService } from './auth/sessionService.js';
import { createDemoIdentityVerifier } from './auth/demoIdentityVerifier.js';
import { createCustomerIdentity } from './auth/customerIdentity.js';
import { calculateQuote, loadCheckoutCatalog, quoteSchema } from './checkout/quote.js';
import { translateImportedCatalog } from './catalogTranslation.js';
import { createOrderRepository, orderSchema } from './checkout/orders.js';
import { createCustomerTools } from './profile/customerTools.js';
import { expandLocalPickupPoints } from './checkout/localPickupPoints.js';
import { sendCustomerMail } from './customerMail.js';
import { sendSupportMessage } from './supportDelivery.js';
import { avatarSchema, createCustomerAvatars, decodeAvatar } from './profile/customerAvatar.js';

const errorMessages = {
  validation: 'Invalid request',
  unauthorized: 'Authentication required',
  not_found: 'Resource not found',
  conflict: 'Request conflicts with current state',
  dependency_unavailable: 'Dependency unavailable',
  internal: 'Internal server error',
  forbidden: 'Operation is not available',
  invalid_credentials: 'Invalid credentials',
  rate_limit: 'Please try again later',
  price_changed: 'Cart total changed',
};

const credentialProperties = {
  email: { type: 'string', minLength: 3, maxLength: 254, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' },
  password: { type: 'string', minLength: 1, maxLength: 128 },
};

function sendError(reply, status, code, requestId) {
  return reply.code(status).send({ code, message: errorMessages[code], requestId, retryable: status >= 500 });
}

export function buildApp({ config, db, deliverCustomerMail = sendCustomerMail, logger = { level: config.logLevel } }) {
  assertSchemaReady(db);
  const mountPath = config.mountPath || '';
  const app = Fastify({
    logger,
    logController: new LogController({ disableRequestLogging: true }),
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    ...(mountPath && { rewriteUrl: request => {
      const url = request.url;
      if (url === mountPath || url.startsWith(mountPath + '?')) return '/' + url.slice(mountPath.length);
      return url.startsWith(mountPath + '/') ? url.slice(mountPath.length) : url;
    } }),
  });
  const profileService = createProfileService(createProfileRepository(db));
  const sessionService = createSessionService(createSessionRepository(db));
  const verifyDemoIdentity = createDemoIdentityVerifier(db);
  const customerIdentity = createCustomerIdentity(db);
  const onlineEnabled = config.enableSandboxPayment === true && config.appEnv !== 'production';
  const reviewOrdersOnly = config.reviewOrdersOnly === true;
  const catalog = loadCheckoutCatalog(config.checkoutCatalogPath);
  const checkoutCatalog = reviewOrdersOnly && onlineEnabled ? expandLocalPickupPoints(catalog) : catalog;
  const orders = createOrderRepository(db, checkoutCatalog, onlineEnabled, { simulateFulfillment: reviewOrdersOnly && onlineEnabled });
  const customerTools = createCustomerTools(db, orders);
  const customerAvatars = createCustomerAvatars(db);
  const ordersEnabled = Boolean(config.enableCustomerOrders && checkoutCatalog && (!reviewOrdersOnly || onlineEnabled));
  const demoEnabled = config.enableDemoSignIn && ['development', 'test', 'demo'].includes(config.appEnv);
  const customerEmail = db.prepare('SELECT email FROM customer_identities WHERE actor_id = ?');
  const customerMailEnabled = Boolean(config.customerSender && config.customerMailKey);
  const customerEnabled = config.enableCustomerSignIn === true;
  const capabilities = { demoSignIn: config.enableDemoSignIn, ...(customerEnabled ? { customerSignIn: true } : {}) };
  const attempts = new Map();
  const attemptWindow = 60_000;
  let lastCleanup = 0;

  function allowCustomerAttempt(ip) {
    const now = Date.now();
    if (now - lastCleanup >= attemptWindow) {
      for (const [key, attempt] of attempts) if (attempt.until <= now) attempts.delete(key);
      lastCleanup = now;
    }
    const prior = attempts.get(ip);
    if (prior?.until > now) {
      if (prior.count >= 10) return false;
      prior.count += 1;
      return true;
    }
    if (attempts.size >= 10_000 && !prior) return false;
    attempts.set(ip, { count: 1, until: now + attemptWindow });
    return true;
  }

  function requireOrigin(request, reply) {
    if (request.headers.origin !== config.publicOrigin) {
      sendError(reply, 403, 'forbidden', request.id);
      return false;
    }
    return true;
  }
  function sessionFromRequest(request) {
    const row = sessionService.find(readSessionCookie(request.headers.cookie, config));
    if (row?.kind === 'customer') return customerEnabled ? row : null;
    return config.appEnv === 'production' ? null : row;
  }
  function sessionBody(row) {
    const id = row.actor_id ?? row.actorId;
    return { status: 'authenticated', user: { id: row.actor_id ?? row.actorId, name: row.display_name ?? row.name }, mode: row.kind, expiresAt: row.expires_at ?? row.expiresAt,
      capabilities: config.orderOperatorActorId === id && row.kind === 'customer' ? { ...capabilities, manageOrders: true } : capabilities };
  }
  function startSession(request, reply, actorId) {
    const row = sessionService.start(actorId, readSessionCookie(request.headers.cookie, config));
    reply.header('Set-Cookie', sessionCookie(config, row.token));
    return reply.code(201).send(sessionBody(row));
  }

  app.addHook('onRequest', (request, reply, done) => {
    request.startedAt = process.hrtime.bigint();
    reply.header('X-Request-Id', request.id);
    reply.header('X-Content-Type-Options', 'nosniff');
    done();
  });

  app.addHook('onResponse', (request, reply, done) => {
    const durationMs = Number(process.hrtime.bigint() - request.startedAt) / 1e6;
    request.log.info({
      requestId: request.id,
      method: request.method,
      route: request.routeOptions?.url ?? 'unmatched',
      status: reply.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
    }, 'request completed');
    done();
  });

  app.setErrorHandler((error, request, reply) => {
    if (error.validation || error.statusCode === 400 || error.statusCode === 415) return sendError(reply, 400, 'validation', request.id);
    request.log.error({ requestId: request.id, category: 'internal' }, 'request failed');
    return sendError(reply, 500, 'internal', request.id);
  });
  app.setNotFoundHandler((request, reply) => sendError(reply, 404, 'not_found', request.id));

  app.get('/api/v1/health', () => ({ status: 'ok' }));
  app.post('/api/v1/catalog-translation', {
    schema: { body: {
      type: 'object', required: ['texts'], additionalProperties: false,
      properties: { texts: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'string', minLength: 1, maxLength: 1500 } } },
    } },
  }, async (request, reply) => {
    if (!requireOrigin(request, reply)) return reply;
    const translations = await translateImportedCatalog(request.body.texts);
    if (!translations) return sendError(reply, 503, 'dependency_unavailable', request.id);
    return { translations };
  });
  app.post('/api/v1/support', { schema: { body: {
    type: 'object', additionalProperties: false, required: ['email', 'message'],
    properties: {
      email: credentialProperties.email,
      message: { type: 'string', minLength: 8, maxLength: 2000, pattern: '\\S' },
    },
  } } }, async (request, reply) => {
    if (!requireOrigin(request, reply)) return reply;
    if (!allowCustomerAttempt(request.ip)) return sendError(reply, 429, 'rate_limit', request.id);
    const email = request.body.email.trim();
    const message = request.body.message.trim();
    if (message.length < 8) return sendError(reply, 400, 'validation', request.id);
    try {
      if (await sendSupportMessage(config, { email, message })) return reply.code(204).send();
    } catch (error) {
      request.log.warn({ errorType: error.name }, 'Support delivery failed');
    }
    return sendError(reply, 503, 'dependency_unavailable', request.id);
  });

  app.post('/api/v1/checkout/quote', { schema: { body: quoteSchema } }, (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!requireOrigin(request, reply)) return reply;
    if (!checkoutCatalog) return sendError(reply, 503, 'dependency_unavailable', request.id);
    const quote = calculateQuote(checkoutCatalog, request.body, orders.reserved);
    return quote.unavailable ? reply.code(409).send(quote) : {
      ...quote, canPlaceOrder: ordersEnabled, canPayOnline: onlineEnabled, reviewOrdersOnly,
    };
  });
  function requireCustomer(request, reply) {
    reply.header('Cache-Control', 'no-store');
    const row = sessionFromRequest(request);
    if (row?.kind === 'customer') return row.actor_id;
    sendError(reply, 401, 'unauthorized', request.id);
    return null;
  }
  function requireCustomerMutation(request, reply) {
    return requireOrigin(request, reply) ? requireCustomer(request, reply) : null;
  }
  app.get('/api/v1/customer/addresses', (request, reply) => {
    const id = requireCustomer(request, reply);
    return id ? { addresses: customerTools.addresses(id) } : reply;
  });
  app.get('/api/v1/customer/checkout', (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const id = requireCustomer(request, reply);
    if (!id) return reply;
    const previousContact = orders?.contact(id);
    const savedPhone = readCustomerPhone.get(id)?.phone;
    const contact = savedPhone ? { ...previousContact, phone: savedPhone } : previousContact ?? null;
    return { addresses: customerTools.addresses(id), contact };
  });
  app.post('/api/v1/customer/addresses', { schema: { body: {
    type: 'object', required: ['city', 'street'], additionalProperties: false,
    properties: {
      city: { type: 'string', minLength: 2, maxLength: 80, pattern: '\\S' },
      street: { type: 'string', minLength: 8, maxLength: 240, pattern: '\\S' },
    },
  } } }, (request, reply) => {
    const id = requireCustomerMutation(request, reply);
    if (!id) return reply;
    if (request.body.city.trim().length < 2 || request.body.street.trim().length < 8) return sendError(reply, 400, 'validation', request.id);
    const address = customerTools.addAddress(id, request.body);
    return address ? reply.code(201).send(address) : sendError(reply, 409, 'conflict', request.id);
  });
  app.delete('/api/v1/customer/addresses/:id', (request, reply) => {
    const id = requireCustomerMutation(request, reply);
    if (!id) return reply;
    customerTools.removeAddress(id, request.params.id);
    return reply.code(204).send();
  });
  app.post('/api/v1/customer/recovery-code', { schema: { body: {
    type: 'object', required: ['password'], additionalProperties: false,
    properties: { password: credentialProperties.password },
  } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const id = requireCustomerMutation(request, reply);
    if (!id) return reply;
    if (!allowCustomerAttempt(request.ip)) return sendError(reply, 429, 'rate_limit', request.id);
    const code = await customerIdentity.issueRecoveryCode(id, request.body.password);
    return code ? { code } : sendError(reply, 401, 'invalid_credentials', request.id);
  });
  app.post('/api/v1/customer/recovery-email', { schema: { body: {
    type: 'object', required: ['email'], additionalProperties: false, properties: { email: credentialProperties.email },
  } } }, (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!requireOrigin(request, reply)) return reply;
    if (!customerEnabled || !customerMailEnabled) return sendError(reply, 503, 'unavailable', request.id);
    if (!allowCustomerAttempt(request.ip)) return sendError(reply, 429, 'rate_limit', request.id);
    const email = request.body.email.toLowerCase();
    const code = customerIdentity.issueEmailRecoveryCode(email);
    if (code) {
      void deliverCustomerMail(config, {
        email,
        subject: 'MyMyShop — восстановление доступа',
        message: 'Код восстановления MyMyShop: ' + code + '\nКод действует 15 минут.',
      }).catch(() => {});
    }
    return reply.code(202).send({ accepted: true });
  });
  app.post('/api/v1/customer/recover', { schema: { body: {
    type: 'object', required: ['email', 'code', 'password'], additionalProperties: false,
    properties: {
      email: credentialProperties.email,
      code: { type: 'string', pattern: '^[A-Za-z0-9_-]{32}$' },
      password: { ...credentialProperties.password, minLength: minimumPasswordLength },
    },
  } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!requireOrigin(request, reply)) return reply;
    if (!customerEnabled) return sendError(reply, 403, 'forbidden', request.id);
    if (!allowCustomerAttempt(request.ip)) return sendError(reply, 429, 'rate_limit', request.id);
    const { email, code, password } = request.body;
    const changed = await customerIdentity.resetPassword(email, code, password);
    return changed ? reply.code(204).send() : sendError(reply, 401, 'invalid_credentials', request.id);
  });
  app.get('/api/v1/customer/reviews', (request, reply) => {
    const id = requireCustomer(request, reply);
    return id ? { reviews: customerTools.reviews(id) } : reply;
  });
  app.put('/api/v1/customer/reviews', { schema: { body: {
    type: 'object', required: ['productId', 'rating', 'comment'], additionalProperties: false,
    properties: {
      productId: { type: 'string', pattern: '^(demo|api):[0-9]{1,16}$' },
      rating: { type: 'integer', minimum: 1, maximum: 5 },
      comment: { type: 'string', minLength: 1, maxLength: 1000, pattern: '\\S' },
    },
  } } }, (request, reply) => {
    const id = requireCustomerMutation(request, reply);
    if (!id) return reply;
    return customerTools.saveReview(id, request.body) ? reply.code(204).send() : sendError(reply, 403, 'forbidden', request.id);
  });
  app.get('/api/v1/product-reviews/:source/:id', { schema: { params: {
    type: 'object', required: ['source', 'id'],
    properties: { source: { enum: ['demo', 'api'] }, id: { type: 'string', pattern: '^[0-9]{1,16}$' } },
  } } }, request => ({ reviews: customerTools.publicReviews(request.params.source + ':' + request.params.id) }));
  app.patch('/api/v1/customer/password', { schema: { body: {
    type: 'object', required: ['currentPassword', 'newPassword'], additionalProperties: false,
    properties: {
      currentPassword: credentialProperties.password,
      newPassword: { ...credentialProperties.password, minLength: minimumPasswordLength },
    },
  } } }, async (request, reply) => {
    const id = requireCustomerMutation(request, reply);
    if (!id) return reply;
    if (!allowCustomerAttempt(request.ip)) return sendError(reply, 429, 'rate_limit', request.id);
    const { currentPassword, newPassword } = request.body;
    if (!await customerIdentity.changePassword(id, currentPassword, newPassword)) return sendError(reply, 401, 'invalid_credentials', request.id);
    return startSession(request, reply, id);
  });
  app.get('/api/v1/orders', (request, reply) => {
    const actorId = requireCustomer(request, reply);
    return actorId ? { orders: orders.list(actorId) } : reply;
  });
  app.get('/api/v1/orders/:id', (request, reply) => {
    const actorId = requireCustomer(request, reply);
    if (!actorId) return reply;
    const order = orders.find(actorId, request.params.id);
    if (!order) return sendError(reply, 404, 'not_found', request.id);
    return customerMailEnabled && order.status === 'awaiting_payment' ? { ...order, confirmationByEmail: true } : order;
  });
  app.post('/api/v1/orders/:id/payment', { schema: { body: {
    type: 'object', required: ['outcome'], additionalProperties: false,
    properties: { outcome: { enum: ['success', 'decline', 'cancel'] } },
  } } }, async (request, reply) => {
    if (!requireOrigin(request, reply)) return reply;
    const actorId = requireCustomer(request, reply);
    if (!actorId) return reply;
    if (!onlineEnabled) return sendError(reply, 403, 'forbidden', request.id);
    const result = orders.pay(actorId, request.params.id, request.body.outcome);
    if (result.code) return sendError(reply, result.code === 'not_found' ? 404 : 409, result.code, request.id);
    let confirmationEmail;
    if (customerMailEnabled && request.body.outcome === 'success' && result.order.paymentSnapshot.status === 'sandbox_paid') {
      const { displayNumber, currency, totals, paymentSnapshot } = result.order;
      const email = customerEmail.get(actorId).email;
      const amount = new Intl.NumberFormat('ru-RU', { style: 'currency', currency }).format(totals.totalMinor / 100);
      const accepted = await deliverCustomerMail(config, {
        email,
        subject: 'MyMyShop — подтверждение заказа № ' + displayNumber,
        message: 'Заказ № ' + displayNumber + '\nПодтверждённая сумма: ' + amount + '\nПодробности в личном кабинете MyMyShop.',
        idempotencyKey: 'order-confirmation/' + paymentSnapshot.reference,
      }).catch(() => false);
      confirmationEmail = accepted ? 'accepted' : 'unavailable';
    }
    return { ...result.order, ...(confirmationEmail && { confirmationEmail }) };
  });
  function requireOperator(request, reply) {
    const actorId = requireCustomer(request, reply);
    if (!actorId) return false;
    if (actorId === config.orderOperatorActorId) return true;
    sendError(reply, 403, 'forbidden', request.id);
    return false;
  }
  app.get('/api/v1/operator/orders', (request, reply) => (
    requireOperator(request, reply) ? { orders: orders.listForOperator() } : reply
  ));
  app.patch('/api/v1/operator/orders/:id', { schema: { body: {
    type: 'object', required: ['action'], additionalProperties: false,
    properties: { action: { enum: ['ready', 'deliver'] } },
  } } }, (request, reply) => {
    if (!requireOrigin(request, reply) || !requireOperator(request, reply)) return reply;
    const result = orders.fulfill(request.params.id, request.body.action);
    if (result.code) return sendError(reply, result.code === 'not_found' ? 404 : 409, result.code, request.id);
    return result.order;
  });
  app.post('/api/v1/orders', { schema: { body: orderSchema } }, (request, reply) => {
    if (!requireOrigin(request, reply)) return reply;
    const actorId = requireCustomer(request, reply);
    if (!actorId) return reply;
    if (!ordersEnabled) return sendError(reply, 503, 'dependency_unavailable', request.id);
    const result = orders.place(actorId, request.body);
    if (result.code === 'stock') return reply.code(409).send({ code: 'stock', unavailable: result.unavailable });
    if (result.code) return sendError(reply, result.code === 'validation' ? 400 : 409, result.code, request.id);
    return reply.code(result.replay ? 200 : 201).send(result.order);
  });
  app.get('/api/v1/ready', (request, reply) => {
    try {
      assertSchemaReady(db);
      return { status: 'ready' };
    } catch {
      request.log.error({ requestId: request.id, category: 'dependency_unavailable' }, 'readiness failed');
      return sendError(reply, 503, 'dependency_unavailable', request.id);
    }
  });

  app.post('/api/v1/session', { schema: { body: {
    type: 'object', additionalProperties: false, required: ['email', 'password'],
    properties: credentialProperties,
  } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!requireOrigin(request, reply)) return reply;
    if (!customerEnabled && !demoEnabled) return sendError(reply, 403, 'forbidden', request.id);
    if (customerEnabled && !allowCustomerAttempt(request.ip)) return sendError(reply, 429, 'rate_limit', request.id);
    const customerId = customerEnabled ? await customerIdentity.verify(request.body) : null;
    const actorId = customerId ?? (demoEnabled ? await verifyDemoIdentity(request.body) : null);
    if (!actorId) return sendError(reply, 401, 'invalid_credentials', request.id);
    return startSession(request, reply, actorId);
  });

  app.post('/api/v1/customers', { schema: { body: {
    type: 'object', additionalProperties: false, required: ['email', 'password', 'displayName'],
    properties: {
      ...credentialProperties,
      password: { ...credentialProperties.password, minLength: minimumPasswordLength },
      displayName: { type: 'string', minLength: 1, maxLength: 80, pattern: '\\S' },
    },
  } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!requireOrigin(request, reply)) return reply;
    if (!customerEnabled) return sendError(reply, 403, 'forbidden', request.id);
    if (!allowCustomerAttempt(request.ip)) return sendError(reply, 429, 'rate_limit', request.id);
    const actorId = await customerIdentity.register(request.body);
    if (!actorId) return sendError(reply, 409, 'conflict', request.id);
    return startSession(request, reply, actorId);
  });

  app.get('/api/v1/session', (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const row = sessionFromRequest(request);
    if (row) return sessionBody(row);
    if (request.headers.cookie?.split(';').some(part => part.trim().startsWith(`${cookieName(config)}=`))) reply.header('Set-Cookie', sessionCookie(config));
    return { status: 'anonymous', user: null, capabilities };
  });

  app.delete('/api/v1/session', (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!requireOrigin(request, reply)) return reply;
    if (request.body !== undefined) return sendError(reply, 400, 'validation', request.id);
    sessionService.end(readSessionCookie(request.headers.cookie, config));
    reply.header('Set-Cookie', sessionCookie(config));
    return reply.code(204).send();
  });

  const readCustomerPhone = db.prepare('SELECT phone FROM customer_identities WHERE actor_id = ?');
  const writeCustomerPhone = db.prepare('UPDATE customer_identities SET phone = ? WHERE actor_id = ?');
  const profileSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['displayName'],
    properties: { displayName: { type: 'string', minLength: 1, maxLength: 80, pattern: '\\S' }, avatar: avatarSchema, phone: { type: 'string', maxLength: 30, pattern: '^[+0-9() -]*$' } },
  };
  const meOptions = { preHandler: (request, reply, done) => {
    reply.header('Cache-Control', 'no-store');
    const session = sessionFromRequest(request);
    request.actorKind = session?.kind ?? null;
    const hasSessionCookie = request.headers.cookie?.split(';').some(part => part.trim().startsWith(`${cookieName(config)}=`));
    request.actorId = session?.actor_id ?? (!hasSessionCookie ? resolveActor(request, config) : null);
    if (!request.actorId) return sendError(reply, 401, 'unauthorized', request.id);
    if (request.method !== 'GET' && session && !requireOrigin(request, reply)) return reply;
    done();
  } };

  function showProfile(request, profile) {
    if (request.actorKind !== 'customer') return profile;
    const avatar = customerAvatars.url(request.actorId);
    return { ...profile, avatarUrl: avatar ? mountPath + avatar : null, phone: readCustomerPhone.get(request.actorId)?.phone ?? null };
  }
  app.get('/api/v1/me', meOptions, request => showProfile(request, profileService.get(request.actorId)));
  app.get('/api/v1/me/avatar', meOptions, (request, reply) => {
    const avatar = request.actorKind === 'customer' && customerAvatars.get(request.actorId);
    return avatar ? reply.type(avatar.mime).send(avatar.content) : sendError(reply, 404, 'not_found', request.id);
  });
  const updateProfile = db.transaction((id, name, avatar, content, phone) => {
    const profile = profileService.update(id, name);
    if (avatar === null) customerAvatars.remove(id);
    else if (avatar) customerAvatars.save(id, avatar.mime, content);
    if (phone !== undefined) writeCustomerPhone.run(phone, id);
    return profile;
  });
  app.patch('/api/v1/me', {
    ...meOptions,
    bodyLimit: 3 * 1024 * 1024,
    schema: { body: profileSchema },
  }, (request, reply) => {
    const { displayName, avatar, phone } = request.body;
    if ((avatar !== undefined || phone !== undefined) && request.actorKind !== 'customer') return sendError(reply, 400, 'validation', request.id);
    const normalizedPhone = phone?.trim();
    if (normalizedPhone && normalizedPhone.replace(/\D/g, '').length < 10) return sendError(reply, 400, 'validation', request.id);
    const content = avatar && decodeAvatar(avatar);
    if (avatar && !content) return sendError(reply, 400, 'validation', request.id);
    return showProfile(request, updateProfile(request.actorId, displayName.trim(), avatar, content, normalizedPhone === undefined ? undefined : normalizedPhone || null));
  });

  return app;
}
