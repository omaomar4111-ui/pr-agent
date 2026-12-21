import { NextRequest, NextResponse } from 'next/server';
import { detectDeviceIntelligence } from '@/lib/deviceIntelligence';

export async function POST(req: NextRequest) {
  try {
    const userAgent = req.headers.get('user-agent') || '';
    const body = await req.json().catch(() => ({}));
    const { screenWidth, screenHeight } = body;

    const telemetry = detectDeviceIntelligence(userAgent, screenWidth, screenHeight);
    
    return NextResponse.json({
      success: true,
      telemetry,
      realEstateRecommendation: telemetry.purchasingPowerTier === 'VIP_LUXURY' 
        ? 'عميل مستهدف بقوة للفيلات والتاون هاوس في التجمع والزايد (High Net Worth)'
        : 'عميل مستهدف للشقق وأنظمة السداد الممتدة'
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: (error as Error).message }, { status: 500 });
  }
}
