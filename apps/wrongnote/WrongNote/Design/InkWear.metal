#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

// Handbill's titles, printed short of ink (`View.inkWorn(size:)`). The landing page's headline
// filter (`InkFilter` in src/app/design/wrong-note/landing/gritty.tsx), made for the app:
//
// 1. The edge bit into the paper: the letter is read a fraction of a point off true, along a
//    smooth noise. It is a move, never a cut, so the edge keeps its soft antialiased pixel
//    (the first version cut the edge at a threshold, which printed as jagged pixels: Bart,
//    2026-12-13, "silly / tacky ... amateur").
// 2. The ink ran thin in places: the whole letter goes a little transparent in soft patches
//    about a third of a letter wide, so the dark ground comes through. Tone, not holes.
//
// Both follow the type's size (`em`, in points), so a 28 pt title is worn like a 62 pt one seen
// from further away, and neither shows a pixel. No specks.

static float2 grad(float2 p) {
    float3 q = fract(float3(p.xyx) * float3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy) * 2.0 - 1.0;
}

// Gradient noise, about -0.7 ... 0.7, smooth to the second derivative.
static float gnoise(float2 p) {
    float2 i = floor(p), f = fract(p);
    float2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = dot(grad(i), f);
    float b = dot(grad(i + float2(1, 0)), f - float2(1, 0));
    float c = dot(grad(i + float2(0, 1)), f - float2(0, 1));
    float d = dot(grad(i + float2(1, 1)), f - float2(1, 1));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

static float two(float2 p) {
    return gnoise(p) + 0.5 * gnoise(p * 2.03 + 17.3);
}

[[ stitchable ]] half4 inkWear(float2 pos, SwiftUI::Layer layer, float strength, float em) {
    // The landing page's headline is 62 pt; everything scales from there, within reason.
    float k = clamp(em / 62.0, 0.5, 1.4);

    // 1. Edges: a wobble 3 to 4 points long at 62 pt, at most about half a point off true.
    //    Shorter or further and it reads as crinkled, which is the look of a filter.
    float2 e = pos * (0.30 / k);
    float2 nudge = float2(two(e), two(e + float2(41.7, 9.2))) * 0.5 * k * strength;
    half4 c = layer.sample(pos + nudge);
    if (c.a <= 0.0h) { return c; }

    // 2. Thin ink: patches wider than tall (the roller's direction), 0.74 ... 1 of the ink.
    float thin = two(pos * float2(0.026, 0.052) / k + float2(3.1, 7.7));
    float ink = 1.0 - strength * 0.26 * smoothstep(-0.35, 0.75, thin);
    return c * half(ink);
}
