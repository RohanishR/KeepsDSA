'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';

interface PatternData {
  _id: string;
  name: string;
  slug: string;
  masteryScore: number;
  totalSolved: number;
  relatedTags: string[];
}

export default function PatternsPage() {
  const [patterns, setPatterns] = useState<PatternData[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchPatterns = async () => {
      try {
        const res = await fetch('/api/patterns');
        const data = await res.json();
        if (data.patterns) {
          setPatterns(data.patterns);
        }
      } catch (error) {
        console.error('Failed to fetch patterns:', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchPatterns();
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto h-full flex flex-col">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight mb-2">Pattern Explorer</h1>
        <p className="text-muted-foreground">Discover new DSA patterns and track your mastery across different categories.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 pb-12">
        {patterns.map((pattern, index) => (
          <motion.div
            key={pattern._id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
          >
            <Link href={`/explore?tag=${encodeURIComponent(pattern.relatedTags[0])}`} className="block h-full">
              <div className="glass-panel p-6 rounded-xl border border-border/20 h-full flex flex-col hover:border-primary/50 transition-colors group">
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary/10 text-primary mb-2">
                    <span className="material-symbols-outlined text-[20px]">
                      {getPatternIcon(pattern.name)}
                    </span>
                  </div>
                  {pattern.masteryScore > 80 && (
                    <span className="material-symbols-outlined text-green-500" title="Mastered">verified</span>
                  )}
                </div>
                
                <h3 className="text-lg font-semibold mb-1 group-hover:text-primary transition-colors">{pattern.name}</h3>
                <p className="text-sm text-muted-foreground mb-6 flex-1">
                  {pattern.totalSolved} {pattern.totalSolved === 1 ? 'problem' : 'problems'} solved
                </p>

                <div className="mt-auto">
                  <div className="flex justify-between text-xs mb-2">
                    <span className="font-medium text-foreground">Mastery</span>
                    <span className="text-primary font-bold">{pattern.masteryScore}%</span>
                  </div>
                  <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                    <motion.div 
                      className="h-full bg-primary"
                      initial={{ width: 0 }}
                      animate={{ width: `${pattern.masteryScore}%` }}
                      transition={{ duration: 1, ease: "easeOut" }}
                    />
                  </div>
                </div>
              </div>
            </Link>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function getPatternIcon(name: string) {
  const mapping: Record<string, string> = {
    'Arrays': 'data_array',
    'Hashing': 'vpn_key',
    'Two Pointers': 'compare_arrows',
    'Sliding Window': 'tab',
    'Binary Search': 'search',
    'Greedy': 'attach_money',
    'Recursion': 'all_inclusive',
    'Backtracking': 'u_turn_left',
    'Stack': 'layers',
    'Queue': 'queue',
    'Linked List': 'linear_scale',
    'Trees': 'account_tree',
    'BST': 'account_tree',
    'Heap': 'sort',
    'Graph': 'hub',
    'BFS': 'waves',
    'DFS': 'water_drop',
    'Union Find': 'join_inner',
    'Dynamic Programming': 'memory',
    'Trie': 'folder_open',
    'Bit Manipulation': '123',
    'Math': 'calculate'
  };
  return mapping[name] || 'extension';
}
