import type { TopicRemedialResourceResult } from '../types/ljk';

export interface FetchTopicRemedialResourcesInput {
  topic: string;
  subject: string;
  className?: string;
  averageAccuracy?: number;
  hardQuestionNumbers?: string[];
}

export async function fetchTopicRemedialResources(
  input: FetchTopicRemedialResourcesInput
): Promise<TopicRemedialResourceResult> {
  const res = await fetch('/api/topic-remedial-resources', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

  const data = (await res.json().catch(() => ({}))) as {
    resource?: TopicRemedialResourceResult;
    error?: string;
  };

  if (!res.ok || !data.resource) {
    throw new Error(
      data.error || `Gagal mencari materi remedial melalui Google Search (HTTP ${res.status}).`
    );
  }

  return data.resource;
}
