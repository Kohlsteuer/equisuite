// src/components/icons/PWAIcon.tsx
import React from 'react';
import { Horse } from 'lucide-react';

const PwaIconSvg: React.FC<{ color?: string; size?: number }> = ({ 
  color = '#4f46e5',  // Indigo-600 als Standard
  size = 512 
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 512 512"
  >
    <rect width="512" height="512" fill={color} rx="128" />
    <foreignObject width="512" height="512">
      <div xmlns="http://www.w3.org/XHTML" 
           style={{ 
             width: '100%', 
             height: '100%', 
             display: 'flex', 
             alignItems: 'center', 
             justifyContent: 'center' 
           }}>
        <Horse style={{ color: 'white', width: '60%', height: '60%' }} />
      </div>
    </foreignObject>
  </svg>
);

export default PwaIconSvg;
