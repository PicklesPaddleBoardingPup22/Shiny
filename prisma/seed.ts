import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // Team skills and bios
  const teamData = {
    jack: {
      skills: ['content creation', 'podcasting', 'frontend', 'developer experience'],
      bio: 'Content maestro and developer advocate. Turns complex ideas into engaging stories.',
    },
    damien: {
      skills: ['voice AI', 'architecture', 'infrastructure', 'real-time systems'],
      bio: 'Fearless leader. Voice AI pioneer and system architect. Living in the future of real-time communication.',
    },
    aidan: {
      skills: ['growth marketing', 'positioning', 'demand gen', 'content strategy'],
      bio: 'Growth strategist with a knack for finding the signal in the noise.',
    },
    erin: {
      skills: ['operations', 'enterprise sales', 'partnerships', 'process design'],
      bio: 'Operations virtuoso who makes the impossible happen on schedule.',
    },
    stuart: {
      skills: ['GTM strategy', 'pricing', 'enterprise SaaS', 'privacy/security'],
      bio: 'Strategic leader navigating the intersection of product and market.',
    },
    hanan: {
      skills: ['full-stack', 'backend', 'integrations', 'rapid prototyping'],
      bio: 'Full-stack wizard who ships features at the speed of thought.',
    },
    travis: {
      skills: ['full-stack', 'frontend', 'developer tools', 'testing'],
      bio: 'Full-stack craftsman who builds seamless experiences from server to screen.',
    },
  };

  // Create the Layercode team
  const users = await Promise.all([
    prisma.user.upsert({
      where: { email: 'jack@layercode.com' },
      update: { profilePicUrl: '/team/jack.png', skills: teamData.jack.skills, bio: teamData.jack.bio },
      create: {
        name: 'Jack',
        scientistName: 'Dr. Decibel',
        email: 'jack@layercode.com',
        profilePicUrl: '/team/jack.png',
        skills: teamData.jack.skills,
        bio: teamData.jack.bio,
      },
    }),
    prisma.user.upsert({
      where: { email: 'damien@layercode.com' },
      update: { profilePicUrl: '/team/damien.png', skills: teamData.damien.skills, bio: teamData.damien.bio },
      create: {
        name: 'Damien',
        scientistName: 'Professor Waveform',
        email: 'damien@layercode.com',
        profilePicUrl: '/team/damien.png',
        skills: teamData.damien.skills,
        bio: teamData.damien.bio,
      },
    }),
    prisma.user.upsert({
      where: { email: 'aidan@layercode.com' },
      update: { profilePicUrl: '/team/aidan.png', skills: teamData.aidan.skills, bio: teamData.aidan.bio },
      create: {
        name: 'Aidan',
        scientistName: 'The Growth Reactor',
        email: 'aidan@layercode.com',
        profilePicUrl: '/team/aidan.png',
        skills: teamData.aidan.skills,
        bio: teamData.aidan.bio,
      },
    }),
    prisma.user.upsert({
      where: { email: 'erin@layercode.com' },
      update: { scientistName: 'Super Special Ops', profilePicUrl: '/team/erin.png', skills: teamData.erin.skills, bio: teamData.erin.bio },
      create: {
        name: 'Erin',
        scientistName: 'Super Special Ops',
        email: 'erin@layercode.com',
        profilePicUrl: '/team/erin.png',
        skills: teamData.erin.skills,
        bio: teamData.erin.bio,
      },
    }),
    prisma.user.upsert({
      where: { email: 'stuart@layercode.com' },
      update: { profilePicUrl: '/team/stuart.png', skills: teamData.stuart.skills, bio: teamData.stuart.bio },
      create: {
        name: 'Stuart',
        scientistName: 'The Scale Scientist',
        email: 'stuart@layercode.com',
        profilePicUrl: '/team/stuart.png',
        skills: teamData.stuart.skills,
        bio: teamData.stuart.bio,
      },
    }),
    prisma.user.upsert({
      where: { email: 'hanan@layercode.com' },
      update: { profilePicUrl: '/team/hanan.png', skills: teamData.hanan.skills, bio: teamData.hanan.bio },
      create: {
        name: 'Hanan',
        scientistName: 'Engineer Alpha',
        email: 'hanan@layercode.com',
        profilePicUrl: '/team/hanan.png',
        skills: teamData.hanan.skills,
        bio: teamData.hanan.bio,
      },
    }),
    prisma.user.upsert({
      where: { email: 'travis@layercode.com' },
      update: { profilePicUrl: '/team/travis.png', skills: teamData.travis.skills, bio: teamData.travis.bio },
      create: {
        name: 'Travis',
        scientistName: 'Engineer Omega',
        email: 'travis@layercode.com',
        profilePicUrl: '/team/travis.png',
        skills: teamData.travis.skills,
        bio: teamData.travis.bio,
      },
    }),
  ]);

  console.log(`Created ${users.length} users:`);
  users.forEach((user) => {
    console.log(`  - ${user.name} (${user.scientistName})`);
  });

  console.log('Seeding complete!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
