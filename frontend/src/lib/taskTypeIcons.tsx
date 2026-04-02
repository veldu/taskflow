import React from 'react';
import { getTaskTypeIconOption } from './taskTypeIconOptions';

interface TaskTypeIconProps {
  iconId: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

export const TaskTypeIcon: React.FC<TaskTypeIconProps> = ({
  iconId,
  size = 16,
  strokeWidth = 2.2,
  className,
}) => {
  const { Icon } = getTaskTypeIconOption(iconId);
  return <Icon size={size} strokeWidth={strokeWidth} className={className} />;
};
