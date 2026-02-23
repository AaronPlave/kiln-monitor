import { useState, useEffect, useCallback } from 'react';
import { X } from 'lucide-react';
import { format } from 'date-fns';

interface NoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (timestamp: string, content: string) => Promise<void>;
  initialContent?: string;
  initialTimestamp?: string;
  firingStartTime: Date;
  firingEndTime?: Date | null;
  mode: 'create' | 'edit';
}

// Format Date to datetime-local input value (YYYY-MM-DDTHH:mm)
function toDateTimeLocalValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

// Parse datetime-local input value to Date
function fromDateTimeLocalValue(value: string): Date {
  return new Date(value);
}

export function NoteModal({
  isOpen,
  onClose,
  onSave,
  initialContent = '',
  initialTimestamp,
  firingStartTime,
  firingEndTime,
  mode,
}: NoteModalProps) {
  const [content, setContent] = useState(initialContent);
  const [dateTimeValue, setDateTimeValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Calculate min/max datetime values
  const minDateTime = toDateTimeLocalValue(firingStartTime);
  const maxDateTime = toDateTimeLocalValue(firingEndTime ?? new Date());

  useEffect(() => {
    if (isOpen) {
      setContent(initialContent);
      setError(null);

      if (initialTimestamp) {
        // Editing: use the existing timestamp
        setDateTimeValue(toDateTimeLocalValue(new Date(initialTimestamp)));
      } else {
        // Creating: default to current time or end time
        const defaultTime = firingEndTime ?? new Date();
        setDateTimeValue(toDateTimeLocalValue(defaultTime));
      }
    }
  }, [isOpen, initialContent, initialTimestamp, firingStartTime, firingEndTime]);

  // Handle escape key
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape' && isOpen) {
      onClose();
    }
  }, [isOpen, onClose]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const handleSave = async () => {
    if (!content.trim()) {
      setError('Please enter a note');
      return;
    }

    if (!dateTimeValue) {
      setError('Please select a date and time');
      return;
    }

    const selectedDate = fromDateTimeLocalValue(dateTimeValue);
    if (selectedDate < firingStartTime) {
      setError('Time cannot be before firing started');
      return;
    }

    const maxTime = firingEndTime ?? new Date();
    if (selectedDate > maxTime) {
      setError('Time cannot be after firing ended');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await onSave(selectedDate.toISOString(), content.trim());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save note');
    } finally {
      setSaving(false);
    }
  };

  // Handle overlay click
  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  if (!isOpen) return null;

  // Format the selected time for display
  const selectedDate = dateTimeValue ? fromDateTimeLocalValue(dateTimeValue) : null;
  const displayTime = selectedDate ? format(selectedDate, 'MMM d, h:mm a') : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={handleOverlayClick}
    >
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-900">
            {mode === 'create' ? 'Add Note' : 'Edit Note'}
          </h3>
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600 rounded"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          {/* DateTime picker */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Date & Time
            </label>
            <input
              type="datetime-local"
              value={dateTimeValue}
              min={minDateTime}
              max={maxDateTime}
              onChange={(e) => setDateTimeValue(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-kiln-500 focus:border-transparent"
            />
            {displayTime && (
              <p className="text-sm text-gray-500 mt-1">{displayTime}</p>
            )}
          </div>

          {/* Note content */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Note
            </label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Enter your note..."
              rows={4}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-kiln-500 focus:border-transparent"
              autoFocus
            />
          </div>

          {/* Error */}
          {error && (
            <p className="text-sm text-red-600">{error}</p>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-gray-200 bg-gray-50 rounded-b-lg">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-white bg-kiln-600 rounded-lg hover:bg-kiln-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
