'use client';

import { useState } from 'react';
import { addToQueue } from '@/lib/actions';
import { Spinner } from '@/components/icons';
import { labelled } from '@/lib/labelled';

/**
 * Adds songs to the queue that is already playing — one track, or a whole
 * second playlist merged into this one.
 *
 * Takes exactly the same links the front door does. Nothing it does interrupts
 * playback: the point of adding to a queue is that the music keeps going while
 * you do it.
 */
export default function AddToQueue() {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!value.trim() || busy) return;

    setBusy(true);
    setNote(null);
    const result = await addToQueue(value);
    setBusy(false);

    if (result.ok) {
      setValue('');
      setNote({
        kind: 'ok',
        text:
          result.added === 1
            ? 'Added one song to the end of the queue.'
            : `Added ${result.added} songs to the end of the queue.`,
      });
      return;
    }
    setNote({ kind: 'bad', text: result.error ?? 'Could not add that.' });
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="mb-3" noValidate>
      <div className="glass flex items-center gap-2 rounded-full p-1 pl-3.5 focus-within:border-gold-400/30">
        <input
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setNote(null);
          }}
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          maxLength={2048}
          placeholder="Add a song or merge a playlist"
          {...labelled('Add a song, or merge another playlist into this queue')}
          className="min-w-0 flex-1 bg-transparent text-[0.78125rem] text-cream-100 outline-none placeholder:text-cream-600"
        />
        <button
          type="submit"
          disabled={busy || !value.trim()}
          className="pill shrink-0 !px-3.5 !py-1.5 !text-[0.75rem] disabled:opacity-40"
        >
          {busy ? <Spinner className="text-[0.8125rem]" /> : 'Add'}
        </button>
      </div>

      {note && (
        // Polite rather than assertive: this is a confirmation, not an alarm,
        // and it must not interrupt whatever a screen reader is mid-way through.
        <p
          role="status"
          className={`mt-2 px-1 text-[0.71875rem] leading-relaxed ${
            note.kind === 'ok' ? 'text-cream-400' : 'text-red-300/90'
          }`}
        >
          {note.text}
        </p>
      )}
    </form>
  );
}
