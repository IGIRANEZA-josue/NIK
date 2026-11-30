/**
 * NIK Salon seed — SAMPLE DATA ONLY (clearly identified, not real business info).
 * Run: npx prisma db seed
 */
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function hash(pw: string) {
  return bcrypt.hash(pw, 12);
}

async function main() {
  console.log('Seeding NIK Salon sample data…');

  // ── Settings (configurable policies — never hardcoded in code) ──
  const settings: Array<[string, unknown, string]> = [
    ['gracePeriodMinutes', 5, 'Grace period in minutes after scheduled time'],
    ['depositAmountRwf', 2000, 'Refundable attendance deposit (RWF)'],
    ['holdExpiryMinutes', 15, 'Temporary booking hold TTL in minutes'],
    ['noShowWaitingMinutes', 15, 'Minutes to wait before marking no-show'],
    ['bufferMinutes', 5, 'Default buffer between appointments'],
    ['cancellationHours', 2, 'Free cancellation window in hours'],
    ['currency', 'RWF', 'Currency code'],
  ];
  for (const [key, value, description] of settings) {
    await prisma.systemSetting.upsert({
      where: { key },
      update: {},
      create: { key, value: value as never, description },
    });
  }

  // ── Branches (sample) ──
  const branches = await Promise.all([
    prisma.branch.create({
      data: {
        name: 'NIK Salon — Kicukiro',
        slug: 'kicukiro',
        address: 'Sample address, Kicukiro, Kigali',
        phone: '+250 700 000 001',
        email: 'kicukiro@niksalon.rw',
        description: 'Sample branch description — edit in admin dashboard.',
        openingTime: '08:00',
        closingTime: '20:00',
      },
    }),
    prisma.branch.create({
      data: {
        name: 'NIK Salon — Giporoso',
        slug: 'giporoso',
        address: 'Sample address, Giporoso, Kigali',
        phone: '+250 700 000 002',
        email: 'giporoso@niksalon.rw',
        description: 'Sample branch description — edit in admin dashboard.',
        openingTime: '08:00',
        closingTime: '20:00',
      },
    }),
    prisma.branch.create({
      data: {
        name: 'NIK Salon — Kibagabaga',
        slug: 'kibagabaga',
        address: 'Sample address, Kibagabaga, Kigali',
        phone: '+250 700 000 003',
        email: 'kibagabaga@niksalon.rw',
        description: 'Sample branch description — edit in admin dashboard.',
        openingTime: '08:00',
        closingTime: '20:00',
      },
    }),
  ]);

  // ── Users ──
  const mkUser = async (email: string, password: string, role: Role, firstName: string, lastName: string) =>
    prisma.user.create({
      data: { email, passwordHash: await hash(password), role, firstName, lastName, phone: '+250 700 000 000' },
    });

  const admin = await mkUser('admin@niksalon.rw', 'Admin123!', Role.SUPER_ADMIN, 'Super', 'Admin');
  const manager = await mkUser('manager@niksalon.rw', 'Manager123!', Role.BRANCH_MANAGER, 'Branch', 'Manager');
  const reception = await mkUser('reception@niksalon.rw', 'Reception123!', Role.RECEPTIONIST, 'Front', 'Desk');
  const barberUser = await mkUser('barber@niksalon.rw', 'Barber123!', Role.BARBER, 'Sample', 'Barber');
  const customerUser = await mkUser('customer@niksalon.rw', 'Customer123!', Role.CUSTOMER, 'Sample', 'Customer');

  const barber = await prisma.barberProfile.create({
    data: {
      userId: barberUser.id,
      bio: 'Sample barber bio — edit in admin dashboard.',
      experienceYears: 5,
      specialty: 'Fades & classic cuts (sample)',
    },
  });
  await prisma.customerProfile.create({ data: { userId: customerUser.id } });

  // ── Services (sample prices — manageable in admin) ──
  const services = await Promise.all([
    prisma.service.create({
      data: { name: 'Classic Haircut (sample)', description: 'Sample service', priceRwf: 5000, durationMinutes: 45, bufferMinutes: 5 },
    }),
    prisma.service.create({
      data: { name: 'Fade + Beard (sample)', description: 'Sample service', priceRwf: 8000, durationMinutes: 60, bufferMinutes: 5 },
    }),
    prisma.service.create({
      data: { name: 'Kids Cut (sample)', description: 'Sample service', priceRwf: 3500, durationMinutes: 30, bufferMinutes: 5 },
    }),
  ]);
  for (const s of services) {
    await prisma.barberService.create({ data: { barberId: barber.id, serviceId: s.id } });
  }

  // ── Barber assigned to all branches + weekly schedule Mon–Sat 08:00–20:00 ──
  for (const b of branches) {
    await prisma.barberBranchAssignment.create({
      data: { barberId: barber.id, branchId: b.id, isPrimary: b.id === branches[0].id },
    });
    for (let day = 1; day <= 6; day++) {
      await prisma.barberSchedule.create({
        data: {
          barberId: barber.id,
          branchId: b.id,
          dayOfWeek: day,
          startTime: '08:00',
          endTime: '20:00',
          breakStart: '13:00',
          breakEnd: '14:00',
        },
      });
    }
  }

  console.log('Seed complete. Demo logins:');
  console.log('  admin@niksalon.rw / Admin123! (SUPER_ADMIN)');
  console.log('  manager@niksalon.rw / Manager123! (BRANCH_MANAGER)');
  console.log('  reception@niksalon.rw / Reception123! (RECEPTIONIST)');
  console.log('  barber@niksalon.rw / Barber123! (BARBER)');
  console.log('  customer@niksalon.rw / Customer123! (CUSTOMER)');
  void admin; void manager; void reception;
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
