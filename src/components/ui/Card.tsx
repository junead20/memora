import React from "react";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "glass" | "interactive" | "glass-interactive";
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ children, className = "", variant = "default", ...props }, ref) => {
    let classes = "card";
    if (variant === "glass") {
      classes = "glass-card";
    } else if (variant === "interactive") {
      classes = "card card-interactive";
    } else if (variant === "glass-interactive") {
      classes = "glass-card card-interactive";
    }

    return (
      <div ref={ref} className={`${classes} ${className}`} {...props}>
        {children}
      </div>
    );
  }
);

Card.displayName = "Card";
export default Card;
