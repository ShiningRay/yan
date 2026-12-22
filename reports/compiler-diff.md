# B4.7 编译器级差分报告

- 语料数：33
- 行为一致：33/33
- Wasm 字节一致：0/33

## 差异说明

自写后端当前走 B4.5 模板补丁路线：输出模块 = 固定运行时（自举 lexer/parser/compiler/semantics 的参考后端编译产物）+ 嵌入源码；
参考后端对同一源码直接生成机器码。两者均为确定性输出，但函数索引、数据段布局、模块长度必然不同。
因此逐字节比较为 0 例一致；规范 §11.12 明确允许自举产物布局差异（以行为为准）。行为差分（stdout、stderr、退出码）全部一致。
待 B4.5 直接全语言代码生成完成后可消除此差异。

## 逐例产物

| 语料 | 参考字节 | 自写字节 | 字节一致 | 行为一致 |
| --- | ---: | ---: | --- | --- |
| bigint | 10651 | 235370 | 否 | 是 |
| compile_duplicate_definition | （编译期拒绝） | 0 | 不适用 | 是 |
| compile_uncovered_suffix | （编译期拒绝） | 0 | 不适用 | 是 |
| crlf_line_endings | 10516 | 235370 | 否 | 是 |
| demo_dfs | 12135 | 235370 | 否 | 是 |
| demo_fibonacci | 11026 | 235370 | 否 | 是 |
| demo_grade | 10884 | 235370 | 否 | 是 |
| demo_longest_match | 10675 | 235370 | 否 | 是 |
| demo_quicksort | 11682 | 235370 | 否 | 是 |
| demo_quotations | 10962 | 235370 | 否 | 是 |
| demo_square | 10612 | 235370 | 否 | 是 |
| longest_match | 10640 | 235370 | 否 | 是 |
| quotation_combinators | 11118 | 235370 | 否 | 是 |
| runtime_iteration_effect_error | 10598 | 235370 | 否 | 是 |
| runtime_non_integer_condition | 10610 | 235370 | 否 | 是 |
| runtime_string_build_error | 10555 | 235370 | 否 | 是 |
| runtime_string_slice_error | 10533 | 235370 | 否 | 是 |
| runtime_underflow | 10500 | 235370 | 否 | 是 |
| runtime_unknown_word | 10532 | 235370 | 否 | 是 |
| runtime_utf8_decode_error | 10554 | 235370 | 否 | 是 |
| runtime_vector_index_error | 10591 | 235370 | 否 | 是 |
| runtime_vector_set_error | 10597 | 235370 | 否 | 是 |
| runtime_vector_slice_error | 10597 | 235370 | 否 | 是 |
| stdio_read | 10504 | 235370 | 否 | 是 |
| stdio_read_empty | 10535 | 235370 | 否 | 是 |
| stdio_stderr | 10521 | 235370 | 否 | 是 |
| stdio_write | 10552 | 235370 | 否 | 是 |
| string_utf8_ops | 10981 | 235370 | 否 | 是 |
| syntax_empty_statement | （编译期拒绝） | 0 | 不适用 | 是 |
| syntax_unclosed_string | （编译期拒绝） | 0 | 不适用 | 是 |
| unicode_whitespace | 10632 | 235370 | 否 | 是 |
| vector_format | 10970 | 235370 | 否 | 是 |
| vector_sequence_ops | 11564 | 235370 | 否 | 是 |

## 哈希样本

| 语料 | 参考 sha256 | 自写 sha256 |
| --- | --- | --- |
| bigint | `c021c748a519b9878dcf7cebc2de55d91e30aba9f5cc6d4e58cb80d45ae44c50` | `2dc3e3ea157b1894ee703bb41888314ead2c6d726f297d7492c471c2fe0ed787` |
| compile_duplicate_definition | `undefined` | `undefined` |
| compile_uncovered_suffix | `undefined` | `undefined` |
| crlf_line_endings | `3735eb69210ed26ea1b5d6982a030f95f59f8000267e77d81c0fb98271c37a41` | `e749c71a35e64a23466966a58ac3e13fed15c731e8e10907caecb9c6b4babb2b` |
| demo_dfs | `07d6e0fcb5b7fa8957f728a2d68b9f2edc6e103425250e58086a69515391ff48` | `1deae3c135473d17225d8f3f4c366697e40a9f12b3ed3a8c033e6c646c3f822c` |
| demo_fibonacci | `5175da26d1a49a461353438b27e286df42d923222ab6580c36e69f133a318b9b` | `219e6bdc7ca1286fadf91ee5670b414cdeaadb5c837372c0a69b23f43687d22e` |
| demo_grade | `633d9ff5251366b5b2e278dbfc6916f72b12d33574a4281487ded5913d95c415` | `9aa4de41bfbeddd2573737427801116a4a8aec393c52d860a3bb012d5073f5f6` |
| demo_longest_match | `5b6bb9fa9b0a8d2c78e41240c4bdb0aafabaea4629fcfeed26279af4bebfa6b2` | `4051654995a19ace88313f657eac14e5057fc7381a1d6d4bc3e530690f6c02e3` |
| demo_quicksort | `4420f36cbf48766407a63939ac6c065880221cd3dde33021addf29093eea185b` | `0c9a7f4895dd299c0aa86e08ce50b98f39a980e13166e2cb0df69224c33789a2` |
| demo_quotations | `bdca07fb95c39b0436b29ac50ce674ff23f9291072cf943f3ebf9b19910c4f62` | `aeda83522ae02d8bc98142d62dfa59326e5653c8d62ecff38a16ee21774d7c9d` |
| demo_square | `822e987d73cedda762261eded87b2c173856f38f88e710a04d351083517f1dcd` | `763197292880449713a82eea59b9af849f0f13b2aa480731b5634ee04da44f74` |
| longest_match | `5f36319e4c2a59f7d600abd72750a658d78df43e328df8f6ec6b4f01390f2dcd` | `40a53dd6b540112c9d429f9774a02d9aff4e16612d107f49f03176bdc5d43994` |
| quotation_combinators | `b9093f50e4a68a986f388ebfa5a8e0640d9a8eddb994b604961b432b661a2bdc` | `3adcf5fd1b2bbd338e681247f5d8b6430ac0a4f1bea599e3fa9fe666d6f795d2` |
| runtime_iteration_effect_error | `70648d712fa8339ea0b71a767b56bffe6743eb593a47f6e6319ca896b7523427` | `0a794398bbb62c76c316089c93f5103c9be8f01bd0a9ab18d8a6529f0eaf4646` |
| runtime_non_integer_condition | `32069053d4043c900ef10e100cce806c8d3c9ca339aaf3ad4a7f6ba4799a0d61` | `0ac1c610e5855d9432926360be896eddfd1048df022d066c1662d1581d873fc0` |
| runtime_string_build_error | `0bcc37fb6775a7c93172111aa1f33173268c653c098a0ba99e2fc1be07e756e3` | `fda428b181bf3e7bea275e6dbb9d1bfa3df92b777b3ea93d07449dfbd37f11d1` |
| runtime_string_slice_error | `95fba35b3c9ddfa8ab1352f4ccc706e6fcc18f65ddcd964f81264445dec78146` | `13acff1a625b3a89b9ed1dc938a7af8aefd68ecead89658a64d92a57713604cc` |
| runtime_underflow | `751c223d33a47f0cab165580b655a528dd65e0b8fb008122902a6126f1c370dd` | `62a697f1891820f53013d3cfcac84cc50aeb3e12d0586ab490577b8a82d14c24` |
| runtime_unknown_word | `2fa1963ced01def7c471db9b2c7493da007cb0b131fd93b66ff70707967c4efc` | `b47ac44e452bf84d04ad2d6c0eb2855fa081b124ee8bb5e1a3c9618c38744840` |
| runtime_utf8_decode_error | `157af9f332dbacefa0ea7270e647e6a34fc4d71f4ea2931c432c2280ef47e243` | `b78a5e43de4efb39b46f1363e496d6e9ea0cd53d39988489812d43150110587f` |
| runtime_vector_index_error | `3b3c6ab008a2078bc283eb3866e5dbd5187c78811eaec03e046b620fc80119a8` | `f87a04fe730690c16f1a314825a5acd2f08423fb85a76a760134d6da412c3bdf` |
| runtime_vector_set_error | `d99c1492cdbfefa28c2914087527e5c60f6a761a92ea0bd697988a0f90e53309` | `cc6a93d13d914f9e219d389e35364a0c49915663ec955a3b3392cd1f2df5e59a` |
| runtime_vector_slice_error | `7468e34f211ead39407d7d97280c751ac1b2411abddd30e3a4b0ad7ab6e8f660` | `effd6516ee517092942f17fce8731566120ceef768a4c21e88e1644056c866d3` |
| stdio_read | `9c11748599ad3ff61b49f5ac1d3bdaae1abee5f28f2e547c37128df825a486be` | `09e6079227749cdb1c3663a1fea81c1f69683b9116fdb8f083c1ce02b78e6ca6` |
| stdio_read_empty | `89eaad2b680902636650d34143342a8786b4c8fe965ee4ae01dbfb61ca3763ed` | `b7ea605b93187cb0e4f836e87df3e6306147f4256aee012b83f8e0ead38c4175` |
| stdio_stderr | `6bfd04ef40a3c9531f5852a3cfdf64f1bbd6fb8ebe1a3be2e0e0296303a1dfaf` | `31b7724bc58d674db2cc841c843d1aadc8ce3b45c1ab1dd252c5fa980acdb79d` |
| stdio_write | `d2bf66e05b9639035676f5bd51a4bd8340d10068e06ad07385704b52c51de6b6` | `46a6246154d80c2e60425bf7d660413c94ed1532d61f185d695440d2d6f56190` |
| string_utf8_ops | `b47dd0e713c12adc37805064a0b77928816d92f64922a9074e11da6f033d143e` | `b11baa35e1d560d93f374144df09a454f85f01a4c620587706633a776cf740bc` |
| syntax_empty_statement | `undefined` | `undefined` |
| syntax_unclosed_string | `undefined` | `undefined` |
| unicode_whitespace | `143d776064408dbc5edd01edc7a225703537c94cbb17d52c4fea6519e805ed3d` | `919e00f557904b6aaae803ceb2b24a87d4c2dc62ab5fbd33cf9d4f335db0c36f` |
| vector_format | `282ec46bd386398dc8f932252ffc702b964a42fe40d6faa1fca714ca5bbc7423` | `d9a4074d9abe2f2b3e71b1d7731a641c2c6f5c226fac93c764fa26761b3b1381` |
| vector_sequence_ops | `b0ceec9a41c560b4271c630901de4f97f928bc54c9d235a338e9c10adff1331f` | `ed50ad857e2c02c7c550c3adbbbdfea95d4aed6bc7805130fecc82ffc842dc20` |
