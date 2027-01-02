export type WalletDevice = {
  appleFirst: boolean;
  phone: boolean;
};

export function walletDevice(userAgent: string): WalletDevice {
  const ua = userAgent || "";
  const android = /Android/i.test(ua);
  const iPhone = /iPhone|iPod/i.test(ua);
  const iPad = /iPad/i.test(ua);
  return {
    appleFirst: !android,
    phone: iPhone || iPad || android,
  };
}
