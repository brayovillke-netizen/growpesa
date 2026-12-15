import { SignJWT, jwtVerify } from 'jose';

function getSecret(): Uint8Array {
  const s = process.env.SUPABASE_JWT_SECRET;
  if (!s) throw new Error('SUPABASE_JWT_SECRET env var not set');
  return new TextEncoder().encode(s);
}

export interface MemberPayload {
  phone: string;
  app_role: 'member' | 'admin' | 'okoa_creator';
  okoa_creator_id?: string;
}

export async function signMemberToken(payload: MemberPayload): Promise<string> {
  return new SignJWT({
    phone: payload.phone,
    app_role: payload.app_role,
    ...(payload.okoa_creator_id ? { okoa_creator_id: payload.okoa_creator_id } : {}),
    role: 'authenticated',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .setAudience('authenticated')
    .setIssuer('growpesa')
    .sign(getSecret());
}

export async function signAdminToken(phone: string): Promise<string> {
  return new SignJWT({
    phone,
    app_role: 'admin',
    role: 'authenticated',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1d')
    .setAudience('authenticated')
    .setIssuer('growpesa')
    .sign(getSecret());
}

export async function signOkoaToken(creatorId: string, phone: string): Promise<string> {
  return new SignJWT({
    phone,
    app_role: 'okoa_creator',
    okoa_creator_id: creatorId,
    role: 'authenticated',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .setAudience('authenticated')
    .setIssuer('growpesa')
    .sign(getSecret());
}

export async function verifyMemberToken(token: string): Promise<MemberPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      audience: 'authenticated',
      issuer: 'growpesa',
    });
    if (!payload.phone && !payload.app_role) return null;
    return {
      phone: String(payload.phone || ''),
      app_role:
        payload.app_role === 'admin'
          ? 'admin'
          : payload.app_role === 'okoa_creator'
          ? 'okoa_creator'
          : 'member',
      okoa_creator_id: payload.okoa_creator_id
        ? String(payload.okoa_creator_id)
        : undefined,
    };
  } catch {
    return null;
  }
}