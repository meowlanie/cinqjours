export function Logo({
  size = 36,
  className,
  alt = "Cinq jours",
}: {
  size?: number;
  className?: string;
  alt?: string;
}) {
  return (
    <img
      src="/logo.png"
      alt={alt}
      width={size}
      height={size}
      className={className}
    />
  );
}
