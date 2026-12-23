import { Pattern } from '@/models/Pattern';
import dbConnect from '@/lib/dbConnect';

// A static map for initial seeding and fallback if DB lookup fails
export const DEFAULT_PATTERNS = [
  { name: 'Arrays', slug: 'arrays', relatedTags: ['Array', 'Matrix'] },
  { name: 'Hashing', slug: 'hashing', relatedTags: ['Hash Table', 'Hash Function'] },
  { name: 'Two Pointers', slug: 'two-pointers', relatedTags: ['Two Pointers'] },
  { name: 'Sliding Window', slug: 'sliding-window', relatedTags: ['Sliding Window'] },
  { name: 'Binary Search', slug: 'binary-search', relatedTags: ['Binary Search'] },
  { name: 'Greedy', slug: 'greedy', relatedTags: ['Greedy'] },
  { name: 'Recursion', slug: 'recursion', relatedTags: ['Recursion'] },
  { name: 'Backtracking', slug: 'backtracking', relatedTags: ['Backtracking'] },
  { name: 'Stack', slug: 'stack', relatedTags: ['Stack', 'Monotonic Stack'] },
  { name: 'Queue', slug: 'queue', relatedTags: ['Queue', 'Monotonic Queue'] },
  { name: 'Linked List', slug: 'linked-list', relatedTags: ['Linked List'] },
  { name: 'Trees', slug: 'trees', relatedTags: ['Tree', 'Binary Tree'] },
  { name: 'BST', slug: 'bst', relatedTags: ['Binary Search Tree'] },
  { name: 'Heap', slug: 'heap', relatedTags: ['Heap (Priority Queue)'] },
  { name: 'Graph', slug: 'graph', relatedTags: ['Graph', 'Directed Acyclic Graph', 'Bipartite Graph'] },
  { name: 'BFS', slug: 'bfs', relatedTags: ['Breadth-First Search'] },
  { name: 'DFS', slug: 'dfs', relatedTags: ['Depth-First Search'] },
  { name: 'Union Find', slug: 'union-find', relatedTags: ['Union Find'] },
  { name: 'Dynamic Programming', slug: 'dynamic-programming', relatedTags: ['Dynamic Programming', 'Memoization'] },
  { name: 'Trie', slug: 'trie', relatedTags: ['Trie'] },
  { name: 'Bit Manipulation', slug: 'bit-manipulation', relatedTags: ['Bit Manipulation'] },
  { name: 'Math', slug: 'math', relatedTags: ['Math', 'Geometry', 'Number Theory'] },
];

/**
 * Initializes the patterns in the database if they don't exist
 */
export async function seedPatterns() {
  await dbConnect();
  
  for (const patternData of DEFAULT_PATTERNS) {
    const existing = await Pattern.findOne({ slug: patternData.slug });
    if (!existing) {
      await Pattern.create(patternData);
    }
  }
}

/**
 * Detects patterns from a list of tags. Returns an array of Pattern ObjectIds.
 * @param tags Array of strings (e.g., ['Array', 'Two Pointers'])
 * @returns Array of ObjectIds corresponding to the matching patterns
 */
export async function detectPatternsFromTags(tags: string[]): Promise<string[]> {
  await dbConnect();
  
  if (!tags || tags.length === 0) return [];

  const matchedPatternIds: string[] = [];
  
  // Find all patterns that have a relatedTag matching one of our problem tags
  const matchingPatterns = await Pattern.find({
    relatedTags: { $in: tags }
  });

  matchingPatterns.forEach(pattern => {
    matchedPatternIds.push(pattern._id.toString());
  });

  return matchedPatternIds;
}
