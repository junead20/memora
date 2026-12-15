import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  wrapperClassName?: string;
  sizeVariant?: "md" | "lg";
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className = "",
      leftIcon,
      rightIcon,
      wrapperClassName = "",
      sizeVariant = "md",
      ...props
    },
    ref
  ) => {
    const inputClass = `input ${sizeVariant === "lg" ? "input-lg" : ""} ${
      leftIcon ? "input-with-icon" : ""
    } ${className}`;

    return (
      <div className={`input-wrapper ${wrapperClassName}`} style={{ width: "100%" }}>
        {leftIcon && <span className="input-icon">{leftIcon}</span>}
        <input ref={ref} className={inputClass} {...props} />
        {rightIcon && (
          <span
            style={{
              position: "absolute",
              right: "var(--space-3)",
              display: "flex",
              alignItems: "center",
              color: "var(--text-muted)",
            }}
          >
            {rightIcon}
          </span>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
export default Input;
