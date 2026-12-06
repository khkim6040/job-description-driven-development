# 01 — 메시지 컴포넌트 하나(브로커, 프로듀서, 혹은 컨슈머)가 순간 지연되었을 때 어떻게 장애로 전파되지 않고 견디는가?

The title is the agent's one-line question taken from item 4 below, to be confirmed. The question
as given (item 2):

> 1번의 가정에 필요한 것들

## Posting facts used

Quoted from [`jd.md`](../jd.md):

> Our messaging layer receives 50+ millions of messages/second serving 100GB/s of network traffic. We do this while efficiently storing over a petabyte of live topic data across ~1k brokers. As a senior engineer, you will partner closely with your team and our biggest users (ML/AI/Search) to build technical solutions that can scale to Reddit’s product growth. You’ll do this while maintaining an extremely high availability and reliability bar to ensure that Reddit’s users continue to get a great experience across our entire product portfolio.

> - Refine and maintain our messaging infrastructure to support the asynchronous communication of services supporting hundreds of millions of users.
> - Own the infrastructure (managed and self-hosted) that supports produce and consume requests along with the necessary tooling and automation to efficiently operate the infrastructure.

> - Software development experience in one or more general purpose programming languages; Golang, Python, C++, Java
> - Experience working closely with technologies like Kafka, and Kubernetes. Strimzi is a huge plus!

The posting does not state:

- a latency target, whether for the producing services' APIs, for produce acknowledgements or end
  to end;
- a message size;
- an availability or durability number, or the window either is measured over;
- which services produce what, or what ML/AI/Search do with what they consume;
- whether "100GB/s of network traffic" counts replication and consumer reads or only what
  producers send;
- which parts are managed and which self-hosted.

## My assumptions

지연 목표, 메시지 크기, 가용성 수치가 없음. 이걸 대략적으로 정해야 함. 또한, 메시지를 어떻게 처리하는 것인지, 데이터 처리 메시지 토폴로지

## My design (before feedback)

이건 너와 나 대화하면서 진행해보자. 이쪽은 토폴로지 지식이 없어서 논의하면서 진행하는게 좋을 것 같아. 지금으로써는 어플리케이션 서버(go, python, c++, java) 가 api 로 트래픽 받고 뒷단 메세징 시스템으로 비동기 이벤트 흘려주는거밖에 생각이 안나네

## Prediction

이것도 당근과 비슷하게 메시지 컴포넌트 하나 - 브로커, 프로듀서, 혹은 컨슈머 가 순간 지연되었을 때 어떻게 대규모 트래픽 처리에서 장애로 전파되지 않고 잘 견딜 수 있는 시스템을 만드는지 알아봐야 할 것 같아

Not given yet: the metric, the expected value or direction, and the mechanism.

## Counterexample → revision

## Scope

## Known measurement limits

<!-- commit here, before the first run -->

## Result

## First unexpected observation

## Retro
