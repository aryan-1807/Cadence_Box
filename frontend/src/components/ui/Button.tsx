import React from "react";

type ButtonVariant = "primary" | "outlineEmerald" | "ghost" | "danger";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  isLoading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#00A651] text-white hover:bg-[#009247] border border-transparent shadow-sm",
  outlineEmerald:
    "bg-white text-[#00A651] border border-[#00A651] hover:bg-[#EBF7F0]",
  ghost: "bg-transparent text-gray-600 hover:bg-gray-100 border border-transparent",
  danger: "bg-red-50 text-red-600 border border-red-200 hover:bg-red-100",
};

export function Button({
  variant = "primary",
  isLoading = false,
  className = "",
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || isLoading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${className}`}
      {...props}
    >
      {isLoading && (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}
