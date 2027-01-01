/* Small parts of the Cup Winners' Cup that stand between instructions of the game (see cwc.c). */
        .intel_syntax noprefix
        .text

/* 0x9047e2: a national cup gives no UEFA Cup place while this cup is played */
        .globl hook_uefa_place
hook_uefa_place:
        test    al, al
        jne     game_904ad8
        cmp     byte ptr [cwc_active], 0
        jne     game_904b28
        jmp     game_9047ea

/* 0x51997c: the winner of a national cup is marked for next season's cup; edx = its id, eax and ecx stay */
        .globl hook_cup_winner
hook_cup_winner:
        push    eax
        mov     edx, dword ptr [0x9cf6ec]
        mov     eax, dword ptr [0xadadfc]
        mov     eax, dword ptr [eax+edx*4]
        test    eax, eax
        je      1f
        cmp     word ptr [eax+0x40], 1998
        jl      2f
1:      mov     edx, dword ptr [0x9cf6f0]
2:      pop     eax
        ret

/* 0x90609a: the club goes to the news of the qualifiers, places 8 and 9; edi = nation, esi = club */
        .globl hook_news_club
hook_news_club:
        cmp     eax, dword ptr [0x9cf6f8]
        je      game_9060a2
        cmp     eax, dword ptr [0x9cf6ec]
        jne     game_9060b5
        mov     eax, 8
        cmp     edi, dword ptr [news_nation]
        jne     1f
        inc     eax
1:      mov     dword ptr [news_nation], edi
        push    dword ptr [esi]
        push    eax
        lea     ecx, [esp+0x24]
        call    news_set
        jmp     game_9060b5

/* The winners of the Inter-Toto Cup do not go to the old UEFA Cup (they first did in 1995): real_entrants + 4 = old.
   0x633c16: what the end of the cup means for a club; 0x633d4d: the list of the UEFA Cup; 0x633af0: the news */
        .globl hook_toto_fate, hook_toto_list, hook_toto_news
hook_toto_fate:
        cmp     word ptr [real_entrants+4], 0
        je      1f
        cmp     al, 1
        jne     1f
        mov     al, 2
1:      cmp     al, 1
        push    edi
        mov     esi, ecx
        jmp     game_633c1b
hook_toto_list:
        cmp     word ptr [real_entrants+4], 0
        jne     game_633e80
        cmp     dword ptr [edi+0xb2], ebp
        jne     game_633e80
        jmp     game_633d59
hook_toto_news:
        cmp     word ptr [real_entrants+4], 0
        jne     game_633bda
        mov     eax, dword ptr [esp+8]
        cmp     al, 1
        jne     game_633bda
        jmp     game_633afc

/* the European cup of a club, for national cups that ask only for the UEFA Cup: this cup counts the same */
        .macro  as_uefa name, reg, club
        .globl  \name
\name:  mov     \reg, dword ptr [\club+0x1db]
        cmp     \reg, dword ptr [0x9cf6ec]
        jne     1f
        mov     \reg, dword ptr [0x9cf6f0]
1:      ret
        .endm
        as_uefa hook_euro_eax_edi, eax, edi
        as_uefa hook_euro_ecx_eax, ecx, eax
        as_uefa hook_euro_edx_ecx, edx, ecx
        as_uefa hook_euro_ecx_edx, ecx, edx

        .data
        .globl news_first, squad_keys
news_first: .byte 0, 8, 10, 20
        .balign 4
squad_keys: .long 0x9cf6e8, 0x9cf6f0, 0x9cf6f8, 0x9cf6ec
