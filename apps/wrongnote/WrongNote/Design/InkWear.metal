#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

// Handbill's titles, printed short of ink (`View.inkWorn()`). Two things, both small:
// the edges are sampled a fraction of a point off true, so they are not ruler straight, and
// thin ink eats into them where a slow noise says the press was light. Solid strokes keep
// their middle; there are no specks.

static float hash21(float2 p) {
    p = fract(p * float2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

static float vnoise(float2 p) {
    float2 i = floor(p), f = fract(p);
    float a = hash21(i), b = hash21(i + float2(1, 0)), c = hash21(i + float2(0, 1)), d = hash21(i + float2(1, 1));
    float2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

[[ stitchable ]] half4 inkWear(float2 pos, SwiftUI::Layer layer, float strength) {
    float2 nudge = float2(vnoise(pos * 0.8) - 0.5, vnoise(pos * 0.8 + 31.7) - 0.5) * 1.1 * strength;
    half4 c = layer.sample(pos + nudge);
    float a = float(c.a);
    if (a <= 0.0) { return c; }
    // Light pressure in patches of a few points, with a finer tooth on top.
    float press = vnoise(pos * 0.22) * 0.65 + vnoise(pos * 1.4) * 0.35;
    float t = strength * (0.12 + 0.55 * pow(1.0 - press, 3.0));
    float kept = smoothstep(t, t + 0.3, a);
    return c * half(kept / a);
}
