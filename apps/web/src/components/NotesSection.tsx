import { useState } from 'react';
import { Plus, Edit2, Trash2, NotebookText } from 'lucide-react';
import { format } from 'date-fns';
import type { NoteResponse } from '@kiln-monitor/shared';
import { NoteModal } from './NoteModal';

interface NotesSectionProps {
  notes: NoteResponse[];
  firingStartTime: Date;
  firingEndTime?: Date | null;
  onCreateNote: (timestamp: string, content: string) => Promise<void>;
  onUpdateNote: (noteId: number, content: string) => Promise<void>;
  onDeleteNote: (noteId: number) => Promise<void>;
  onNoteHover?: (noteId: number | null) => void;
}

export function NotesSection({
  notes,
  firingStartTime,
  firingEndTime,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onNoteHover,
}: NotesSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteResponse | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);

  const handleOpenCreate = () => {
    setEditingNote(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (note: NoteResponse) => {
    setEditingNote(note);
    setModalOpen(true);
  };

  const handleSave = async (timestamp: string, content: string) => {
    if (editingNote) {
      await onUpdateNote(editingNote.id, content);
    } else {
      await onCreateNote(timestamp, content);
    }
  };

  const handleDelete = async (noteId: number) => {
    await onDeleteNote(noteId);
    setDeleteConfirm(null);
  };

  return (
    <div className="bg-white rounded-lg shadow">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <NotebookText className="w-5 h-5 text-gray-500" />
          <h3 className="font-semibold text-gray-900">Notes</h3>
          {notes.length > 0 && (
            <span className="text-sm text-gray-500">({notes.length})</span>
          )}
        </div>
        <button
          onClick={handleOpenCreate}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-kiln-600 bg-kiln-50 rounded-lg hover:bg-kiln-100 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Note
        </button>
      </div>

      {/* Notes list */}
      <div className="divide-y divide-gray-100">
        {notes.length === 0 ? (
          <div className="px-4 py-8 text-center text-gray-500">
            <p className="text-sm">No notes yet</p>
            <p className="text-xs mt-1">Click "Add Note" to create one</p>
          </div>
        ) : (
          notes.map((note) => (
            <div
              key={note.id}
              className="px-4 py-3 transition-colors hover:bg-indigo-50 cursor-pointer"
              onMouseEnter={() => onNoteHover?.(note.id)}
              onMouseLeave={() => onNoteHover?.(null)}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  {/* Time badge */}
                  <div className="mb-1">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700">
                      {format(new Date(note.timestamp), 'MMM d, h:mm a')}
                    </span>
                  </div>
                  {/* Content */}
                  <p className="text-sm text-gray-700 whitespace-pre-wrap">{note.content}</p>
                </div>
                {/* Actions */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => handleOpenEdit(note)}
                    className="p-1.5 text-gray-400 hover:text-gray-600 rounded hover:bg-gray-100"
                    title="Edit note"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  {deleteConfirm === note.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleDelete(note.id)}
                        className="px-2 py-1 text-xs font-medium text-white bg-red-500 rounded hover:bg-red-600"
                      >
                        Delete
                      </button>
                      <button
                        onClick={() => setDeleteConfirm(null)}
                        className="px-2 py-1 text-xs font-medium text-gray-600 bg-gray-100 rounded hover:bg-gray-200"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDeleteConfirm(note.id)}
                      className="p-1.5 text-gray-400 hover:text-red-500 rounded hover:bg-gray-100"
                      title="Delete note"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal */}
      <NoteModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingNote(null);
        }}
        onSave={handleSave}
        initialContent={editingNote?.content}
        initialTimestamp={editingNote?.timestamp}
        firingStartTime={firingStartTime}
        firingEndTime={firingEndTime}
        mode={editingNote ? 'edit' : 'create'}
      />
    </div>
  );
}
