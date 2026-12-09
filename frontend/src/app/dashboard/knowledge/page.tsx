'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, FileText, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button, Card, InputField, PageHeader, StatusBadge } from '@/components/ui/primitives';

export default function KnowledgePage() {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<any[] | null>(null);
  const [selectedDocChunks, setSelectedDocChunks] = useState<{ title: string; chunks: any[] } | null>(null);
  const [error, setError] = useState('');

  const { data } = useQuery({
    queryKey: ['knowledge'],
    queryFn: () => apiFetch<{ documents: any[] }>('/knowledge'),
  });
  const documents = data?.documents || [];

  const ingestMutation = useMutation({
    mutationFn: () =>
      apiFetch('/knowledge/ingest', {
        method: 'POST',
        body: JSON.stringify({ title, content, mime_type: 'text/markdown' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['knowledge'] });
      setTitle('');
      setContent('');
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'Ingestion failed'),
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Select a file first');
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title || file.name);
      return apiFetch('/knowledge/upload', { method: 'POST', body: fd });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['knowledge'] });
      setFile(null);
      setTitle('');
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'File upload failed'),
  });

  const reindexMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/knowledge/${id}/reindex`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['knowledge'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/knowledge/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['knowledge'] }),
  });

  const searchMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ hits: any[] }>('/knowledge/search', {
        method: 'POST',
        body: JSON.stringify({ query: searchQuery, top_k: 5 }),
      }),
    onSuccess: (res) => setSearchHits(res.hits),
  });

  const inspectChunks = async (doc: any) => {
    const res = await apiFetch<{ chunks: any[] }>(`/knowledge/${doc.id}/chunks`);
    setSelectedDocChunks({ title: doc.title, chunks: res.chunks });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 05 • Python Document Pipeline"
        title="Knowledge Ingestion & Vector Retrieval"
        description="Upload TXT, Markdown, CSV, JSON, or PDF documents to the FastAPI chunking and embedding pipeline. Every chunk is strictly tenant-isolated."
      />

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Ingestion Panel */}
        <Card className="p-5 lg:col-span-6">
          <h2 className="mb-4 flex items-center gap-2 font-display text-base font-bold">
            <Upload className="h-4 w-4 text-[var(--accent)]" /> Ingest Knowledge Document
          </h2>
          <div className="space-y-4">
            <InputField
              label="Document Title"
              placeholder="Q4 Security Compliance Runbook"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
                Paste Markdown / Text Content
              </span>
              <textarea
                rows={4}
                placeholder="Paste operational guidelines, policies, or product documentation..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <Button
              onClick={() => ingestMutation.mutate()}
              disabled={ingestMutation.isPending || !title.trim() || content.trim().length < 10}
              className="w-full sm:w-auto"
            >
              {ingestMutation.isPending ? 'Chunking & Indexing...' : 'Ingest & Index Text'}
            </Button>

            <div className="border-t border-[var(--border)] pt-4">
              <span className="mb-2 block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
                Or Upload File (.txt, .md, .csv, .json, .pdf)
              </span>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="file"
                  accept=".txt,.md,.csv,.json,.pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="text-xs text-[var(--muted)] file:mr-3 file:rounded file:border-0 file:bg-[var(--surface-2)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--text)]"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!file || uploadMutation.isPending}
                  onClick={() => uploadMutation.mutate()}
                >
                  Upload File
                </Button>
              </div>
            </div>
          </div>
        </Card>

        {/* Tenant-Isolated Retrieval Tester */}
        <Card className="p-5 lg:col-span-6">
          <h2 className="mb-4 flex items-center gap-2 font-display text-base font-bold">
            <Search className="h-4 w-4 text-[var(--accent)]" /> Hybrid Retrieval Inspector
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchQuery.trim()) searchMutation.mutate();
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              placeholder="Query tenant vector store (e.g., cross-tenant SLA, approval gate)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <Button type="submit" disabled={searchMutation.isPending}>
              Search
            </Button>
          </form>

          <div className="mt-4 space-y-2.5">
            {searchHits === null ? (
              <p className="text-xs text-[var(--muted)]">
                Run a query to inspect scored semantic + lexical retrieval chunks within your tenant boundary.
              </p>
            ) : searchHits.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No matching chunks found in this tenant.</p>
            ) : (
              searchHits.map((h) => (
                <div key={h.chunk_id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-bold">{h.document_title}</span>
                    <span className="font-mono text-[11px] text-[var(--accent)]">score {h.score.toFixed(3)}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{h.content}</p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Document Inventory */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-sm font-bold uppercase tracking-wider">Indexed Documents ({documents.length})</h2>
          </div>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {documents.map((doc) => (
            <div key={doc.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="h-4 w-4 text-[var(--accent)]" />
                  <span className="font-display text-sm font-bold">{doc.title}</span>
                  <StatusBadge status={doc.status} />
                </div>
                <p className="mt-1 font-mono text-xs text-[var(--muted)]">
                  {doc.filename} • {doc.chunk_count} chunks • {doc.file_size_bytes} bytes
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => inspectChunks(doc)}>
                  View Chunks
                </Button>
                <Button size="sm" variant="secondary" onClick={() => reindexMutation.mutate(doc.id)}>
                  <RefreshCw className="h-3.5 w-3.5" /> Re-index
                </Button>
                <button onClick={() => deleteMutation.mutate(doc.id)} className="p-1.5 text-[var(--muted)] hover:text-red-400">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {selectedDocChunks && (
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold">Chunks: {selectedDocChunks.title}</h3>
            <button onClick={() => setSelectedDocChunks(null)} className="text-xs text-[var(--muted)]">Close</button>
          </div>
          <div className="space-y-2">
            {selectedDocChunks.chunks.map((c) => (
              <div key={c.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3">
                <span className="font-mono text-[10px] text-[var(--accent)]">
                  CHUNK #{c.chunk_index} • {c.token_count} tokens
                </span>
                <p className="mt-1 text-xs text-[var(--text)]">{c.content}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
