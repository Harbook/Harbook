"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Megaphone, Send, Users } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Pagination,
  Textarea,
} from "@/components/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/shared/page-header";
import { useToast } from "@/hooks/use-toast";

type Audience = "everyone" | "authors" | "subscribers";

interface BroadcastResult {
  audience: Audience;
  sent: number;
}

interface BroadcastHistory {
  id: string;
  title: string;
  body: string | null;
  audience: Audience;
  createdAt: string;
  user: { username: string; name: string | null };
}

export default function AdminBroadcastPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<Audience>("everyone");
  const [lastResult, setLastResult] = useState<BroadcastResult | null>(null);
  const [page, setPage] = useState(1);

  const history = useQuery({
    queryKey: ["admin", "broadcasts", page],
    queryFn: () =>
      api.getPage<BroadcastHistory>("/admin/notifications/broadcast", {
        query: { page, pageSize: 10 },
      }),
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      api.post<{ broadcast: BroadcastResult }>("/admin/notifications/broadcast", {
        title: title.trim(),
        body: body.trim() || null,
        audience,
      }),
    onSuccess: ({ broadcast }) => {
      setLastResult(broadcast);
      setTitle("");
      setBody("");
      toast.success(t("broadcastSent", { count: broadcast.sent }));
      void queryClient.invalidateQueries({ queryKey: ["admin", "broadcasts"] });
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  const isValid = title.trim().length > 0;

  return (
    <div className="space-y-6">
      <PageHeader title={t("broadcast")} description={t("broadcastDesc")} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardContent className="space-y-4 p-6">
            <Input
              label={t("broadcastTitle")}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
              placeholder={t("broadcastTitlePlaceholder")}
            />

            <Textarea
              label={t("broadcastBody")}
              rows={4}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={1000}
              placeholder={t("broadcastBodyPlaceholder")}
            />

            <Select value={audience} onValueChange={(value) => setAudience(value as Audience)}>
              <SelectTrigger label={t("broadcastAudience")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="everyone">
                  <Users className="me-2 h-4 w-4" aria-hidden="true" />
                  {t("broadcastEveryone")}
                </SelectItem>
                <SelectItem value="authors">{t("broadcastAuthors")}</SelectItem>
                <SelectItem value="subscribers">{t("broadcastSubscribers")}</SelectItem>
              </SelectContent>
            </Select>

            {isValid && (
              <Card className="border-dashed bg-muted/30">
                <CardContent className="space-y-2 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {t("broadcastPreview")}
                  </p>
                  <div className="ink-card flex items-start gap-3 p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--amber)/0.18)]">
                      <Megaphone className="h-4 w-4 amber-text" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{title}</p>
                      {body && <p className="mt-0.5 text-xs text-muted-foreground">{body}</p>}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="flex justify-end">
              <Button
                onClick={() => sendMutation.mutate()}
                loading={sendMutation.isPending}
                disabled={!isValid}
              >
                <Send className="me-1.5 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                {t("send")}
              </Button>
            </div>

            {lastResult && (
              <Card className="border-[hsl(var(--teal)/0.4)] bg-[hsl(var(--teal)/0.06)]">
                <CardContent className="p-4 text-sm">
                  <p className="font-medium teal-text">
                    {t("broadcastSent", { count: lastResult.sent })}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("broadcastAudience")}: {lastResult.audience}
                  </p>
                </CardContent>
              </Card>
            )}
          </CardContent>
        </Card>

        <aside className="space-y-3 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardContent className="p-0">
              <div className="border-b px-4 py-3">
                <h3 className="text-sm font-semibold">{t("broadcastHistory")}</h3>
              </div>
              {history.isLoading ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  {tCommon("loading")}
                </div>
              ) : (history.data?.items.length ?? 0) === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  {t("noBroadcasts")}
                </div>
              ) : (
                <ul className="max-h-[500px] divide-y overflow-y-auto">
                  {history.data!.items.map((item) => (
                    <li key={item.id} className="px-4 py-3 text-xs">
                      <p className="font-medium">{item.title}</p>
                      {item.body && (
                        <p className="mt-0.5 line-clamp-2 text-muted-foreground">{item.body}</p>
                      )}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <Badge variant="outline" className="text-[10px]">
                          {item.audience}
                        </Badge>
                        <span className="text-muted-foreground">
                          {item.user.name ?? item.user.username}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {history.data && history.data.meta.totalPages > 1 && (
                <div className="border-t p-3">
                  <Pagination
                    page={history.data.meta.page}
                    totalPages={history.data.meta.totalPages}
                    onPageChange={setPage}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}