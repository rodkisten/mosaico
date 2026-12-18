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
            ["Curtidas", likes, setLikes, 1000],
            ["Reposts", shares, setShares, 500],
            ["Respostas", comments, setComments, 100],
          ] as const
        ).map(([label, value, setter, max]) => (
          <div key={label} className="space-y-3">
            <div className="flex justify-between">
              <span>{label}</span>
              <span className="tabular-nums">{value}</span>
            </div>
            <Slider
              aria-label={label}
              value={[value]}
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
