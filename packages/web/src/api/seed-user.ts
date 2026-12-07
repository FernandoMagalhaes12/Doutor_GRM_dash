import { hashPassword } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { db } from './database';
import { user, account } from './database/auth-schema';
import { ALLOWED_EMAIL } from './auth';
const password=process.env.DOUTOR_LOGIN_PASSWORD;
if(!password || password.length<12) throw new Error('Defina uma senha de pelo menos 12 caracteres pelo formulário seguro.');
const existing=(await db.select().from(user).where(eq(user.email,ALLOWED_EMAIL)))[0];
if(!existing) {
  const id=crypto.randomUUID(), now=new Date();
  await db.transaction(async tx=>{
    await tx.insert(user).values({id,email:ALLOWED_EMAIL,name:'Gestão Barragem Doutor',emailVerified:false,createdAt:now,updatedAt:now});
    await tx.insert(account).values({id:crypto.randomUUID(),userId:id,accountId:id,providerId:'credential',password:await hashPassword(password),createdAt:now,updatedAt:now});
  });
  console.log('Conta restrita criada com senha criptograficamente derivada. Cadastro público desativado.');
} else console.log('Conta existente preservada.');