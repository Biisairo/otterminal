/* 교차 check 전용 최소 헤더 (rust/scripts/cross-check.sh). 산출물을 링크하지 않는다.
   Apple SDK 가 없는 호스트(Linux 러너)에서 darwin 대상을 검사할 때 ring 의 base.h 가 읽는다. */
#pragma once
#define TARGET_OS_MAC 1
#define TARGET_OS_OSX 1
#define TARGET_OS_IPHONE 0
#define TARGET_OS_IOS 0
#define TARGET_OS_SIMULATOR 0
#define TARGET_OS_TV 0
#define TARGET_OS_WATCH 0
#define TARGET_OS_VISION 0
