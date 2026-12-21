import type { PrismaClient } from "@prisma/client";

/**
 * Starter taxonomy. Created only when missing — admin renames/edits survive
 * re-seeding. Admins can add unlimited categories from the dashboard.
 */

interface CategorySeed {
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  children?: Array<{ slug: string; name: string; description: string; sortOrder: number }>;
}

const CATEGORIES: CategorySeed[] = [
  {
    slug: "fiction",
    name: "Fiction",
    description: "Novels, short stories and imaginative writing",
    sortOrder: 0,
    children: [
      {
        slug: "fantasy",
        name: "Fantasy",
        description: "Magic, worlds and epic adventures",
        sortOrder: 0,
      },
      {
        slug: "mystery",
        name: "Mystery & Thriller",
        description: "Crime, suspense and page-turners",
        sortOrder: 1,
      },
      {
        slug: "romance",
        name: "Romance",
        description: "Love stories and relationships",
        sortOrder: 2,
      },
    ],
  },
  {
    slug: "non-fiction",
    name: "Non-fiction",
    description: "Real stories, essays and reporting",
    sortOrder: 1,
  },
  {
    slug: "technology",
    name: "Technology",
    description: "Software, hardware and the future of tech",
    sortOrder: 2,
    children: [
      {
        slug: "programming",
        name: "Programming",
        description: "Languages, engineering and craft",
        sortOrder: 0,
      },
      {
        slug: "ai",
        name: "AI & Machine Learning",
        description: "Models, tooling and applied AI",
        sortOrder: 1,
      },
    ],
  },
  {
    slug: "business",
    name: "Business & Finance",
    description: "Startups, markets and money",
    sortOrder: 3,
  },
  {
    slug: "self-development",
    name: "Self-development",
    description: "Habits, productivity and growth",
    sortOrder: 4,
  },
  {
    slug: "science",
    name: "Science",
    description: "Research, discovery and explainers",
    sortOrder: 5,
  },
  {
    slug: "health",
    name: "Health & Wellness",
    description: "Fitness, nutrition and mental health",
    sortOrder: 6,
  },
  {
    slug: "education",
    name: "Education",
    description: "Teaching, learning and study guides",
    sortOrder: 7,
  },
  { slug: "history", name: "History", description: "Events, eras and biographies", sortOrder: 8 },
  {
    slug: "arts",
    name: "Arts & Design",
    description: "Visual arts, music and design",
    sortOrder: 9,
  },
  {
    slug: "poetry",
    name: "Poetry",
    description: "Verse, prose poetry and spoken word",
    sortOrder: 10,
  },
  {
    slug: "children",
    name: "Children's Books",
    description: "Stories for young readers",
    sortOrder: 11,
  },
];

export async function seedCategories(prisma: PrismaClient): Promise<number> {
  let count = 0;

  for (const category of CATEGORIES) {
    const parent = await prisma.category.upsert({
      where: { slug: category.slug },
      update: {},
      create: {
        slug: category.slug,
        name: category.name,
        description: category.description,
        sortOrder: category.sortOrder,
        isActive: true,
      },
    });
    count++;

    for (const child of category.children ?? []) {
      await prisma.category.upsert({
        where: { slug: child.slug },
        update: {},
        create: {
          slug: child.slug,
          name: child.name,
          description: child.description,
          sortOrder: child.sortOrder,
          parentId: parent.id,
          isActive: true,
        },
      });
      count++;
    }
  }

  return count;
}
