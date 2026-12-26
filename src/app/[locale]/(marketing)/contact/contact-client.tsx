"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { LifeBuoy, Mail, MessageSquare, Scale, Send } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

type Topic = "general" | "support" | "billing" | "copyright" | "press";

/**
 * CHANGE (seo): moved out of page.tsx unchanged so the route can be a server
 * component that exports generateMetadata. Only the export name changed
 * (ContactPage → ContactClient); every hook, validation rule, API call and
 * piece of markup below is exactly as it was.
 */
export function ContactClient() {
  const t = useTranslations("contact");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const toast = useToast();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState<Topic>("general");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = useMutation({
    mutationFn: () =>
      api.post("/contact", {
        name: name.trim(),
        email: email.trim(),
        topic,
        message: message.trim(),
      }),
    onSuccess: () => {
      setSent(true);
      setName("");
      setEmail("");
      setMessage("");
      setErrors({});
    },
    onError: (error) => {
      if (error instanceof ApiClientError && error.details && typeof error.details === "object") {
        const fields = error.details as Record<string, string[]>;
        const mapped: Record<string, string> = {};
        for (const [key, value] of Object.entries(fields)) {
          if (Array.isArray(value) && value[0]) mapped[key] = value[0];
        }
        setErrors(mapped);
      }
      toast.error(t("failed"), error instanceof ApiClientError ? error.message : undefined);
    },
  });

  const validate = () => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = tErrors("validation");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = tErrors("validation");
    if (message.trim().length < 20) next.message = t("messageMin");
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const channels = [
    { icon: LifeBuoy, key: "support", topic: "support" as Topic },
    { icon: Mail, key: "billing", topic: "billing" as Topic },
    { icon: Scale, key: "copyright", topic: "copyright" as Topic },
  ];

  return (
    <div className="mx-auto max-w-[1100px] space-y-10 px-4 pb-24 pt-28 sm:px-6">
      <header className="max-w-2xl space-y-4">
        <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">{t("title")}</h1>
        <p className="text-pretty leading-8 text-muted-foreground">{t("subtitle")}</p>
        <div className="rule-line h-px w-full" />
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardContent className="space-y-4 p-6 sm:p-8">
            {sent ? (
              <div className="space-y-4 py-8 text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--teal)/0.16)]">
                  <MessageSquare className="teal-text h-7 w-7" aria-hidden="true" />
                </span>
                <h2 className="text-xl font-semibold">{t("sentTitle")}</h2>
                <p className="mx-auto max-w-md text-sm leading-7 text-muted-foreground">
                  {t("sentBody")}
                </p>
                <Button variant="outline" onClick={() => setSent(false)}>
                  {t("sendAnother")}
                </Button>
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label={t("name")}
                    value={name}
                    error={errors.name}
                    onChange={(event) => setName(event.target.value)}
                    autoComplete="name"
                  />
                  <Input
                    label={t("email")}
                    type="email"
                    value={email}
                    error={errors.email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                  />
                </div>

                <Select value={topic} onValueChange={(value) => setTopic(value as Topic)}>
                  <SelectTrigger label={t("topic")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(["general", "support", "billing", "copyright", "press"] as Topic[]).map(
                      (value) => (
                        <SelectItem key={value} value={value}>
                          {t(`topics.${value}`)}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>

                <Textarea
                  label={t("message")}
                  hint={t("messageHint")}
                  rows={6}
                  value={message}
                  error={errors.message}
                  onChange={(event) => setMessage(event.target.value)}
                  maxLength={4000}
                />

                <Button
                  className="w-full"
                  size="lg"
                  onClick={() => {
                    if (validate()) submit.mutate();
                  }}
                  loading={submit.isPending}
                >
                  <Send className="me-2 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                  {tCommon("confirm")} — {t("send")}
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-3">
          {channels.map(({ icon: Icon, key, topic: value }) => (
            <Card key={key} className="ink-card-hover">
              <CardContent className="flex items-start gap-3 p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary">
                  <Icon className="ink-text h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold">{t(`channels.${key}.title`)}</p>
                  <p className="text-xs leading-6 text-muted-foreground">
                    {t(`channels.${key}.body`)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTopic(value)}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {t("useTopic")}
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}

          <Card>
            <CardContent className="space-y-2 p-5 text-xs leading-6 text-muted-foreground">
              <p>{t("legalNote")}</p>
              <Link href="/dmca" className="font-medium text-primary hover:underline">
                {t("dmcaLink")}
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
