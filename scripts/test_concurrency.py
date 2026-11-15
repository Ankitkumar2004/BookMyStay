#!/usr/bin/env python3
"""
Concurrency test: fires N simultaneous booking requests for the same room
to prove row-level locking guarantees only one succeeds (201) and the
rest receive 409 Conflict.

Usage:
    python scripts/test_concurrency.py

Requires:
    pip install httpx
"""
import asyncio
import httpx
import sys
from datetime import date, timedelta

BASE_URL = "https://localhost/api"
CONCURRENT_REQUESTS = 10


async def book(client: httpx.AsyncClient, check_in: date, check_out: date, room_id: int, results: list) -> int:
    payload = {
        "guest_name": "Test Guest",
        "guest_email": "test@example.com",
        "room_id": room_id,
        "check_in": str(check_in),
        "check_out": str(check_out),
    }
    resp = await client.post(f"{BASE_URL}/reservations", json=payload, timeout=30.0)
    results.append(resp.status_code)
    return resp.status_code


async def main() -> None:
    check_in = date.today() + timedelta(days=30)
    check_out = check_in + timedelta(days=3)

    # First, fetch available rooms
    async with httpx.AsyncClient(verify=False, follow_redirects=True) as client:
        avail = await client.get(
            f"{BASE_URL}/rooms/availability",
            params={"check_in": str(check_in), "check_out": str(check_out)},
            timeout=10.0,
        )
        if avail.status_code != 200:
            print(f"ERROR: Could not get available rooms: {avail.status_code}")
            print(f"       Response body: {avail.text}")
            sys.exit(1)

        rooms = avail.json()
        if not rooms:
            print("ERROR: No available rooms for test period")
            sys.exit(1)

        room_id = rooms[0]["id"]
        print(f"Testing with room_id={room_id} for {check_in} → {check_out}")
        print(f"Firing {CONCURRENT_REQUESTS} concurrent booking requests...")

        results: list[int] = []
        tasks = [
            book(client, check_in, check_out, room_id, results)
            for _ in range(CONCURRENT_REQUESTS)
        ]
        await asyncio.gather(*tasks)

    created = results.count(201)
    conflict = results.count(409)
    other = [r for r in results if r not in (201, 409)]

    print("\nResults:")
    print(f"  201 Created:  {created}")
    print(f"  409 Conflict: {conflict}")
    print(f"  Other:        {other}")

    if created == 1 and conflict == CONCURRENT_REQUESTS - 1:
        print("\n✓ PASS: Exactly one booking succeeded, all others got 409")
        sys.exit(0)
    else:
        print(f"\n✗ FAIL: Expected 1 × 201 and {CONCURRENT_REQUESTS - 1} × 409")
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
