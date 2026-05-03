import React from 'react';
import { RichTextEditor } from '../../components/editor/RichTextEditor';

interface NotesWidgetProps {
  widgetId: string;
  content: string;
  onContentChange: (newContent: string) => void;
  editable?: boolean;
}

export const NotesWidget: React.FC<NotesWidgetProps> = ({ widgetId, content, onContentChange, editable = true }) => {
  void widgetId;

  return (
    <RichTextEditor
      value={content}
      onChange={onContentChange}
      editable={editable}
      placeholder="Write '/' to see commands..."
      className="h-full w-full"
    />
  );
};
