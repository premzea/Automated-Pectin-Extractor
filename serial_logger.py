"""
Serial logger for the pectin extractor Arduino sketch.

Reads keyword-tagged lines from the serial port and stores them:
  - DATA,<millis>,<reactorT>,<heaterT>,<coolerT>,<pH>,<lux>,<conductivity>
      -> one row per reading cycle in the SQLite DB (table: readings) and a CSV.
  - STATUS,<message>[,<value>]
      -> logged to the console and a status table, for run/stop/setpoint events.

Usage:
    python serial_logger.py --port COM5           (Windows)
    python serial_logger.py --port /dev/ttyACM0    (Linux/Uno Q)
    python serial_logger.py --port /dev/tty.usbmodemXXXX  (macOS)

Send commands to the Arduino from the same script with --run, --stop,
--set-t, --set-ph, or interactively (see send_command()).

Requires: pyserial
    pip install pyserial
"""

import argparse
import csv
import sqlite3
import sys
import time
from datetime import datetime, timezone

import serial

DB_PATH = "pectin_extractor.db"
CSV_PATH = "pectin_extractor_readings.csv"

CSV_HEADER = [
    "timestamp_utc", "arduino_millis", "reactor_T_C", "heater_T_C",
    "cooler_T_C", "pH", "lux", "conductivity",
]


def init_db(conn: sqlite3.Connection) -> None:
    conn.execute("""
        CREATE TABLE IF NOT EXISTS readings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp_utc TEXT NOT NULL,
            arduino_millis INTEGER,
            reactor_T_C REAL,
            heater_T_C REAL,
            cooler_T_C REAL,
            pH REAL,
            lux REAL,
            conductivity REAL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS status_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp_utc TEXT NOT NULL,
            message TEXT,
            value TEXT
        )
    """)
    conn.commit()


def init_csv() -> None:
    try:
        with open(CSV_PATH, "x", newline="") as f:
            csv.writer(f).writerow(CSV_HEADER)
    except FileExistsError:
        pass  # already has a header from a previous run


def to_float_or_none(value: str):
    if value == "NA":
        return None
    try:
        return float(value)
    except ValueError:
        return None


def handle_data_line(fields, conn: sqlite3.Connection, csv_writer, csv_file) -> None:
    # fields = ["DATA", millis, reactorT, heaterT, coolerT, pH, lux, conductivity]
    if len(fields) != 8:
        print(f"[WARN] malformed DATA line, expected 8 fields, got {len(fields)}: {fields}")
        return

    ts = datetime.now(timezone.utc).isoformat()
    arduino_millis = to_float_or_none(fields[1])
    reactor_t = to_float_or_none(fields[2])
    heater_t = to_float_or_none(fields[3])
    cooler_t = to_float_or_none(fields[4])
    ph = to_float_or_none(fields[5])
    lux = to_float_or_none(fields[6])
    conductivity = to_float_or_none(fields[7])

    conn.execute(
        """INSERT INTO readings
           (timestamp_utc, arduino_millis, reactor_T_C, heater_T_C, cooler_T_C, pH, lux, conductivity)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (ts, arduino_millis, reactor_t, heater_t, cooler_t, ph, lux, conductivity),
    )
    conn.commit()

    csv_writer.writerow([ts, arduino_millis, reactor_t, heater_t, cooler_t, ph, lux, conductivity])
    csv_file.flush()

    print(f"[DATA] t={ts} reactorT={reactor_t} heaterT={heater_t} coolerT={cooler_t} "
          f"pH={ph} lux={lux} cond={conductivity}")


def handle_status_line(fields, conn: sqlite3.Connection) -> None:
    # fields = ["STATUS", message, value(optional)]
    message = fields[1] if len(fields) > 1 else ""
    value = fields[2] if len(fields) > 2 else None
    ts = datetime.now(timezone.utc).isoformat()

    conn.execute(
        "INSERT INTO status_events (timestamp_utc, message, value) VALUES (?, ?, ?)",
        (ts, message, value),
    )
    conn.commit()

    print(f"[STATUS] t={ts} {message}" + (f" = {value}" if value else ""))


def send_command(ser: serial.Serial, command: str) -> None:
    ser.write((command.strip() + "\n").encode("utf-8"))
    print(f"[SENT] {command.strip()}")


def main():
    parser = argparse.ArgumentParser(description="Log pectin extractor serial data to SQLite + CSV.")
    parser.add_argument("--port", required=True, help="Serial port, e.g. COM5 or /dev/ttyACM0")
    parser.add_argument("--baud", type=int, default=9600)
    parser.add_argument("--run", action="store_true", help="Send RUN immediately on connect")
    parser.add_argument("--set-t", type=float, default=None, help="Send SET,T,<value> on connect")
    parser.add_argument("--set-ph", type=float, default=None, help="Send SET,PH,<value> on connect")
    args = parser.parse_args()

    conn = sqlite3.connect(DB_PATH)
    init_db(conn)
    init_csv()

    try:
        ser = serial.Serial(args.port, args.baud, timeout=1)
    except serial.SerialException as e:
        print(f"[ERROR] could not open {args.port}: {e}")
        sys.exit(1)

    time.sleep(2)  # give the board time to reset after the port opens

    if args.set_t is not None:
        send_command(ser, f"SET,T,{args.set_t}")
    if args.set_ph is not None:
        send_command(ser, f"SET,PH,{args.set_ph}")
    if args.run:
        send_command(ser, "RUN")

    print(f"[INFO] logging to {DB_PATH} and {CSV_PATH}. Ctrl+C to stop.")

    with open(CSV_PATH, "a", newline="") as csv_file:
        csv_writer = csv.writer(csv_file)
        try:
            while True:
                raw = ser.readline().decode("utf-8", errors="replace").strip()
                if not raw:
                    continue

                fields = raw.split(",")
                tag = fields[0]

                if tag == "DATA":
                    handle_data_line(fields, conn, csv_writer, csv_file)
                elif tag == "STATUS":
                    handle_status_line(fields, conn)
                else:
                    # Anything unrecognized (e.g. debug prints) just gets echoed.
                    print(f"[RAW] {raw}")

        except KeyboardInterrupt:
            print("\n[INFO] stopping logger.")
        finally:
            ser.close()
            conn.close()


if __name__ == "__main__":
    main()
