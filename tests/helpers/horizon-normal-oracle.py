# SPDX-License-Identifier: Apache-2.0
"""Bounded independent geometric normal oracle; reads JSON, never JS source."""
import decimal
import json
import math
import struct
import sys

MAX_BYTES = 4 * 1024 * 1024
BOUND = decimal.Decimal.from_float(2.0 ** -48)

def need(condition, message):
    if not condition:
        raise ValueError(message)

def pairs(rows):
    result = {}
    for key, value in rows:
        need(key not in result, 'duplicate JSON key')
        result[key] = value
    return result

def finite(value):
    need(type(value) in (int, float) and math.isfinite(value), 'nonfinite/non-numeric coordinate')
    return float(value)

def geometric_normal(points, precision):
    with decimal.localcontext() as context:
        context.prec = precision
        p = [[decimal.Decimal.from_float(finite(x)) for x in row] for row in points]
        # Exact Float32 positions have finite binary expansions. Decimal at
        # these precisions retains all subtraction/product terms independently
        # of JavaScript Math.hypot and of its reciprocal-multiply normalization.
        u = [p[1][i] - p[0][i] for i in range(3)]
        v = [p[2][i] - p[0][i] for i in range(3)]
        cross = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
        length = sum(x*x for x in cross).sqrt()
        need(length > decimal.Decimal('1e-9'), 'degenerate triangle')
        return [+(x/length) for x in cross]

def ordered_bits(number):
    bits = struct.unpack('>q', struct.pack('>d', number))[0]
    return bits if bits >= 0 else -(bits + 2**63)

def qualify(frame):
    need(isinstance(frame, dict) and set(frame) == {'name', 'road'}, 'invalid frame fields')
    need(isinstance(frame['name'], str) and 0 < len(frame['name']) <= 64, 'invalid frame identity')
    road = frame['road']
    need(isinstance(road, list) and len(road) == 192, 'expected the admitted 192-triangle fixture')
    maximum = decimal.Decimal(0)
    max_ulp = 0
    for triangle in road:
        need(isinstance(triangle, dict), 'triangle record required')
        points, normal = triangle.get('points'), triangle.get('normal')
        need(isinstance(points, list) and len(points) == 3 and all(isinstance(p, list) and len(p) == 3 for p in points), 'three points required')
        need(isinstance(normal, list) and len(normal) == 3, 'three normal components required')
        for p in points:
            for value in p:
                value = finite(value)
                need(abs(value) <= 2000, 'coordinate bound')
                need(struct.unpack('>f', struct.pack('>f', value))[0] == value, 'road position must retain exact Float32 identity')
        low, high = geometric_normal(points, 100), geometric_normal(points, 160)
        need(list(map(float, low)) == list(map(float, high)), 'independent precision stability unresolved')
        need(high[1] >= decimal.Decimal('.15'), 'wrong winding or unsupported slope')
        for observed, expected in zip(normal, high):
            observed = finite(observed)
            with decimal.localcontext() as context:
                context.prec = 160
                error = abs(decimal.Decimal.from_float(observed) - expected)
            need(error <= BOUND, 'normal exceeds finite-fixture absolute bound')
            maximum = max(maximum, error)
            max_ulp = max(max_ulp, abs(ordered_bits(observed) - ordered_bits(float(expected))))
    return {'name': frame['name'], 'triangles': len(road), 'maximumAbsoluteError': float(maximum), 'maximumULPToRoundedIndependentNormal': max_ulp}

def main():
    raw = sys.stdin.buffer.read(MAX_BYTES + 1)
    need(len(raw) <= MAX_BYTES, 'input exceeds bound')
    data = json.loads(raw, object_pairs_hook=pairs, parse_constant=lambda value: (_ for _ in ()).throw(ValueError('nonfinite JSON constant')))
    need(isinstance(data, dict) and set(data) == {'schema', 'frames'} and data['schema'] == 'qsol.horizon004.normal-input.v1', 'invalid input schema')
    frames = data['frames']
    need(isinstance(frames, list) and 0 < len(frames) <= 4, 'bounded frame inventory required')
    rows = [qualify(frame) for frame in frames]
    need(len({row['name'] for row in rows}) == len(rows), 'duplicate frame identity')
    print(json.dumps({'schema': 'qsol.horizon004.normal-qualification.v1', 'status': 'EXECUTED', 'algorithm': 'Independent exact-position cross product and Decimal square root at 100/160 digits',
                      'domain': 'Cape Aster seed7331, low/high, 192 contact triangles; no universal runtime error claim', 'absoluteBound': float(BOUND),
                      'boundMeaning': 'Supplemental finite-fixture normal bound; exact same-runtime frozen-reference equality remains required', 'frames': rows}, separators=(',', ':')))

if __name__ == '__main__':
    main()
