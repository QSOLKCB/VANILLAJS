# SPDX-License-Identifier: Apache-2.0
"""Independent Decimal samples for three interior points on the Blender ramp's first face."""
import argparse
from decimal import Decimal as D, ROUND_FLOOR, ROUND_HALF_UP, getcontext
import json
from pathlib import Path

getcontext().prec = 60
PI = D('3.14159265358979323846264338327950288419716939937510582097494')
R, M = D('.48'), D('.18')
TINT = ((23, 137, 143), (255, 189, 99))
# Analytic -Z, Y coordinates in metres, from the metre-space ramp corners.
UV = [(D('5.5'), D('1.875')), (D(7), D('1.875')), (D('5.5'), D('2.25'))]
PATH = Path(__file__).resolve().parents[1] / 'tests/fixtures/asset-gateway/surface.json'


def unit(v):
    length = sum(x*x for x in v).sqrt()
    return tuple(x / length for x in v)


def albedo(byte):
    x = D(byte)/255
    return x/D('12.92') if x <= D('.04045') else ((x+D('.055'))/D('1.055'))**D('2.4')


def display(x):
    x = min(D(1), max(D(0), x))
    y = D('12.92')*x if x <= D('.0031308') else D('1.055')*x**(D(5)/12)-D('.055')
    return int((255*y).to_integral_value(rounding=ROUND_HALF_UP))


def grain(u, v):
    # 0.75 tiles/metre, 8 samples/tile. Evaluate a weighted sum over the four corners.
    def weights(x):
        i = int((6*x).to_integral_value(rounding=ROUND_FLOOR))
        f = 6*x-i
        t = 3*f*f-2*f**3
        return [(i % 8, 1-t), ((i+1) % 8, t)]

    def cell(i, j):
        n = (41 ^ (i*0x9e3779b1) ^ (j*0x85ebca77)) % 2**32
        for shift, k in ((16, 0x7feb352d), (15, 0x846ca68b)):
            n = ((n ^ (n >> shift))*k) % 2**32
        return D(n ^ (n >> 16))/(2**32-1)
    return sum(wx*wy*cell(x, y) for x, wx in weights(u) for y, wy in weights(v))


def studio(base):
    # The first face has normal +X. Use tangent-space GGX and uncancelled Smith terms.
    view = unit((D(1), D(1), D(1)))
    light = unit((D('.65'), D(1), D('.4')))
    half = unit([a+b for a, b in zip(view, light)])
    vh = sum(a*b for a, b in zip(view, half))
    a2 = R**4
    def tan2(c):
        return 1/(c*c)-1
    def g(c):
        return 2/(1+(1+a2*tan2(c)).sqrt())
    v, l, h = view[0], light[0], half[0]
    distribution = a2/(PI*h**4*(a2+tan2(h))**2)
    f0 = D('.04')*(1-M)+base*M
    f = f0+(1-f0)*(1-vh)**5
    spec = distribution*f*g(l)*g(v)/(4*l*v)
    diffuse = (1-M)*(1-f)*base/PI
    return D('.22')*base+PI*l*(diffuse+spec)


def report():
    rows = []
    for pattern in ('checker', 'stone'):
        for index, (u, v) in enumerate(UV):
            w = D((0, 1, 1)[index]) if pattern == 'checker' else grain(u, v)
            base = [(1-w)*albedo(a)+w*albedo(b) for a, b in zip(*TINT)]
            lit = [studio(x) for x in base]
            rows.append(dict(pattern=pattern, uv=[float(u), float(v)], weight=float(w),
                             baseLinear=list(map(float, base)), linear=list(map(float, lit)),
                             rgb8=list(map(display, lit))))
    return json.dumps(rows, indent=2)+'\n'


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    if parser.parse_args().check:
        if PATH.read_text(encoding='utf8') != report():
            raise SystemExit('MATERIAL-002 reference mismatch')
        print('Verified six Decimal material samples')
    else:
        print(report(), end='')
