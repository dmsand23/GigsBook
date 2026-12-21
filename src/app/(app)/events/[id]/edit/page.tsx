'use client';
// src/app/(app)/events/[id]/edit/page.tsx
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { EventForm } from '@/components/event-form';
import { useEvents } from '@/components/providers/events-provider';
import { Alert, Spinner } from '@/components/ui';
import { useLanguage } from '@/lib/i18n';

export default function EditEventPage() {
  const { id } = useParams<{ id: string }>();
  const { events, loading } = useEvents();
  const { t } = useLanguage();
  const record = events.find((e) => e.id === id);
  if (loading) return <Spinner label={t.eventForm.loadingEvent} />;
  if (!record) {
    return (
      <div className="flex max-w-md flex-col gap-3">
        <Alert tone="error">{t.eventForm.eventNotFound}</Alert>
        <Link prefetch href="/events" className="font-bold text-accent-fg">{t.eventForm.backToMyEvents}</Link>
      </div>
    );
  }
  return <EventForm key={`${record.id}-${record.updatedAt}`} record={record} />;
}
