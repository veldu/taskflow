import React from 'react';
import { RichTextEditor } from '../../components/editor/RichTextEditor';

interface NotesWidgetProps {
  widgetId: string;
  content: string;
  onContentChange: (newContent: string) => void;
}

export const NotesWidget: React.FC<NotesWidgetProps> = ({ widgetId, content, onContentChange }) => {
  void widgetId;

  return (
    <RichTextEditor
      value={content}
      onChange={onContentChange}
      placeholder="Write '/' to see commands..."
      className="h-full w-full"
    />
  );
};
