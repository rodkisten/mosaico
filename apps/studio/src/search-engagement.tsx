import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";

type NumberSetter = (value: number) => void;
type StringSetter = (value: string) => void;

export function SearchEngagement({
  likes,
  shares,
  comments,
  since,
  until,
  setLikes,
  setShares,
  setComments,
  setSince,
  setUntil,
}: {
  likes: number;
  shares: number;
  comments: number;
  since: string;
  until: string;
  setLikes: NumberSetter;
  setShares: NumberSetter;
  setComments: NumberSetter;
  setSince: StringSetter;
  setUntil: StringSetter;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Engajamento</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {(
          [
            ["Curtidas", likes, setLikes, 5000],
            ["Reposts", shares, setShares, 5000],
            ["Respostas", comments, setComments, 100],
          ] as const
        ).map(([label, value, setter, max]) => (
          <div key={label} className="space-y-3">
            <div className="flex justify-between">
              <span>{label}</span>
              <Input
                aria-label={label + " mínimas"}
                type="number"
                inputMode="numeric"
                min={0}
                max={label === "Respostas" ? max : 100000}
                step={1}
                value={value}
                className="h-8 w-28 text-right tabular-nums !text-base"
                onChange={(event) =>
                  setter(
                    Math.max(
                      0,
                      Math.min(
                        label === "Respostas" ? max : 100000,
                        Math.trunc(Number(event.target.value) || 0),
                      ),
                    ),
                  )
                }
              />
            </div>
            <Slider
              aria-label={label}
              value={[Math.min(value, max)]}
              max={max}
              onValueChange={(next) =>
                setter(Array.isArray(next) ? (next[0] ?? 0) : next)
              }
            />
          </div>
        ))}
        <div className="grid grid-cols-2 gap-2">
          <label>
            Desde
            <Input
              type="date"
              value={since}
              onChange={(e) => setSince(e.target.value)}
            />
          </label>
          <label>
            Até
            <Input
              type="date"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
            />
          </label>
        </div>
      </CardContent>
    </Card>
  );
}
