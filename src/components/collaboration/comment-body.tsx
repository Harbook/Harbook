import { Link } from "@/i18n/navigation";

/** Renders @mentions as profile links. No HTML injection — text nodes only. */
export function CommentBody({ body }: { body: string }) {
  const parts = body.split(/(@[a-z0-9_]{2,30})/gi);
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-7">
      {parts.map((part, index) => {
        if (/^@[a-z0-9_]{2,30}$/i.test(part)) {
          const username = part.slice(1).toLowerCase();
          if (username === "all") {
            return (
              <span key={index} className="amber-text font-semibold">
                {part}
              </span>
            );
          }
          return (
            <Link
              key={index}
              href={`/authors/${username}`}
              className="font-medium text-primary hover:underline"
            >
              {part}
            </Link>
          );
        }
        return <span key={index}>{part}</span>;
      })}
    </p>
  );
}
