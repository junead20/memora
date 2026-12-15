import React from "react";

interface MemoraLogoProps {
  size?: number;
  showText?: boolean;
  className?: string;
}

export const MemoraLogo: React.FC<MemoraLogoProps> = ({ 
  size = 36, 
  showText = true,
  className = "" 
}) => {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {/* Logo Icon - Brain with Memory Nodes */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ flexShrink: 0 }}
      >
        <defs>
          <linearGradient id="memora-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style={{ stopColor: "hsl(265, 90%, 65%)", stopOpacity: 1 }} />
            <stop offset="100%" style={{ stopColor: "hsl(200, 95%, 60%)", stopOpacity: 1 }} />
          </linearGradient>
          <filter id="glow">
            <feGaussianBlur stdDeviation="2" result="coloredBlur"/>
            <feMerge>
              <feMergeNode in="coloredBlur"/>
              <feMergeNode in="SourceGraphic"/>
            </feMerge>
          </filter>
        </defs>
        
        {/* Background Circle */}
        <circle 
          cx="24" 
          cy="24" 
          r="22" 
          fill="url(#memora-gradient)" 
          opacity="0.15"
        />
        
        {/* Brain Shape - Stylized */}
        <path
          d="M24 10C17.372 10 12 15.372 12 22c0 2.5.8 4.8 2.1 6.7.3.4.4.9.2 1.4-.5 1.2-.7 2.5-.7 3.9 0 5.5 4.5 10 10 10h1c5.5 0 10-4.5 10-10 0-1.4-.2-2.7-.7-3.9-.2-.5-.1-1 .2-1.4 1.3-1.9 2.1-4.2 2.1-6.7 0-6.628-5.372-12-12-12z"
          fill="url(#memora-gradient)"
          opacity="0.9"
        />
        
        {/* Memory Nodes - Connected Dots */}
        <g filter="url(#glow)">
          {/* Central node */}
          <circle cx="24" cy="24" r="2.5" fill="white" />
          
          {/* Top left cluster */}
          <circle cx="17" cy="18" r="1.8" fill="white" opacity="0.9" />
          <line x1="19" y1="19" x2="22" y2="22.5" stroke="white" strokeWidth="1.2" opacity="0.6" />
          
          {/* Top right cluster */}
          <circle cx="31" cy="18" r="1.8" fill="white" opacity="0.9" />
          <line x1="29" y1="19" x2="26" y2="22.5" stroke="white" strokeWidth="1.2" opacity="0.6" />
          
          {/* Bottom left cluster */}
          <circle cx="16" cy="30" r="1.8" fill="white" opacity="0.9" />
          <line x1="18" y1="29" x2="22" y2="25.5" stroke="white" strokeWidth="1.2" opacity="0.6" />
          
          {/* Bottom right cluster */}
          <circle cx="32" cy="30" r="1.8" fill="white" opacity="0.9" />
          <line x1="30" y1="29" x2="26" y2="25.5" stroke="white" strokeWidth="1.2" opacity="0.6" />
          
          {/* Middle left */}
          <circle cx="14" cy="24" r="1.5" fill="white" opacity="0.8" />
          <line x1="16.5" y1="24" x2="21.5" y2="24" stroke="white" strokeWidth="1.2" opacity="0.6" />
          
          {/* Middle right */}
          <circle cx="34" cy="24" r="1.5" fill="white" opacity="0.8" />
          <line x1="31.5" y1="24" x2="26.5" y2="24" stroke="white" strokeWidth="1.2" opacity="0.6" />
        </g>
        
        {/* Sparkle effect */}
        <g opacity="0.7">
          <circle cx="20" cy="14" r="0.8" fill="white" />
          <circle cx="28" cy="14" r="0.8" fill="white" />
          <circle cx="37" cy="20" r="0.8" fill="white" />
        </g>
      </svg>

      {/* Text Logo */}
      {showText && (
        <span
          style={{
            fontSize: `${size * 0.65}px`,
            fontWeight: 800,
            background: "var(--gradient-primary)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
            letterSpacing: "-0.02em",
            lineHeight: 1,
          }}
        >
          MEMORA
        </span>
      )}
    </div>
  );
};

export default MemoraLogo;
